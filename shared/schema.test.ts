import { describe, expect, it } from "vitest";
import {
  amendInputSchema, defaultSettings, draftInputSchema, emptyDraft, entrySchema, holdingSchema,
  quotableTypeSchema, settingsSchema,
} from "./schema.ts";

const entry = (name: string) => ({
  id: crypto.randomUUID(), name, balanceSgd: 100, asOf: "2026-07-01",
});
const holding = () => ({
  id: crypto.randomUUID(), ticker: "VOO", type: "etf" as const,
  quantity: 25, priceUsd: 603.79, valueUsd: 15094.75, asOf: "2026-07-01",
});

describe("draftInputSchema", () => {
  it("accepts a valid draft and strips unknown keys", () => {
    const parsed = draftInputSchema.parse({
      ...emptyDraft(), holdings: [holding()], fxRate: 1.328,
      updatedAt: "2026-07-01T00:00:00Z", // unknown on input → stripped
    });
    expect(parsed.holdings).toHaveLength(1);
    expect("updatedAt" in parsed).toBe(false);
  });

  it.each([
    ["bankSavings", 6], ["cpf", 5], ["property", 2],
  ] as const)("rejects %s over its limit", (key, count) => {
    const draft = emptyDraft();
    draft.assets[key] = Array.from({ length: count }, (_, i) => entry(`a${i}`));
    expect(draftInputSchema.safeParse(draft).success).toBe(false);
  });

  it("rejects a 6th credit card but allows 6 loans", () => {
    const six = Array.from({ length: 6 }, (_, i) => entry(`x${i}`));
    const bad = { ...emptyDraft(), liabilities: { creditCards: six, loans: [] } };
    const ok = { ...emptyDraft(), liabilities: { creditCards: [], loans: six } };
    expect(draftInputSchema.safeParse(bad).success).toBe(false);
    expect(draftInputSchema.safeParse(ok).success).toBe(true);
  });
});

describe("holdingSchema name", () => {
  it("accepts a holding with or without a name", () => {
    expect(holdingSchema.parse({ ...holding(), name: "Apple Inc" }).name).toBe("Apple Inc");
    expect(holdingSchema.safeParse(holding()).success).toBe(true);
  });

  it("rejects an empty name and one over 80 characters", () => {
    expect(holdingSchema.safeParse({ ...holding(), name: "" }).success).toBe(false);
    expect(holdingSchema.safeParse({ ...holding(), name: "x".repeat(81) }).success).toBe(false);
  });
});

describe("holdingSchema", () => {
  it("rejects non-uuid id, bad date, zero quantity", () => {
    expect(holdingSchema.safeParse({ ...holding(), id: "nope" }).success).toBe(false);
    expect(holdingSchema.safeParse({ ...holding(), asOf: "01/07/2026" }).success).toBe(false);
    expect(holdingSchema.safeParse({ ...holding(), quantity: 0 }).success).toBe(false);
  });

  it("refuses a negative instrument position", () => {
    expect(holdingSchema.safeParse({ ...holding(), quantity: -1 }).success).toBe(false);
    expect(holdingSchema.safeParse({ ...holding(), valueUsd: -1 }).success).toBe(false);
  });

  it("accepts a zero or negative cash balance", () => {
    const cash = (n: number) => ({ ...holding(), type: "cash", quantity: n, priceUsd: 1, valueUsd: n });
    expect(holdingSchema.safeParse(cash(-250.5)).success).toBe(true);
    expect(holdingSchema.safeParse(cash(0)).success).toBe(true);
  });
});

describe("amendInputSchema", () => {
  it("requires snapshotDate and fxRate, refuses totals", () => {
    const base = { ...emptyDraft(), snapshotDate: "2026-06-26", fxRate: 1.328 };
    expect(amendInputSchema.safeParse(base).success).toBe(true);
    expect(amendInputSchema.safeParse({ ...base, fxRate: undefined }).success).toBe(false);
    const withTotals = amendInputSchema.parse({ ...base, totals: { netWorthSgd: 1 } });
    expect("totals" in withTotals).toBe(false); // stripped, recomputed server-side
  });
});

describe("holdingSchema strategy", () => {
  it("accepts a holding with or without a strategy", () => {
    expect(holdingSchema.safeParse(holding()).success).toBe(true);
    expect(holdingSchema.safeParse({ ...holding(), strategy: "Long Term" }).success).toBe(true);
  });
  it("rejects an empty or over-long strategy", () => {
    expect(holdingSchema.safeParse({ ...holding(), strategy: "" }).success).toBe(false);
    expect(holdingSchema.safeParse({ ...holding(), strategy: "x".repeat(41) }).success).toBe(false);
  });
});

describe("settingsSchema", () => {
  it("accepts the default settings", () => {
    expect(settingsSchema.safeParse(defaultSettings()).success).toBe(true);
    expect(defaultSettings().strategies).toEqual(["China", "Turn Around", "Speculative", "Long Term"]);
  });
  it("requires at least one strategy and caps the list at 20", () => {
    expect(settingsSchema.safeParse({ strategies: [] }).success).toBe(false);
    expect(settingsSchema.safeParse({
      strategies: Array.from({ length: 21 }, (_, i) => `s${i}`),
    }).success).toBe(false);
  });
  it("rejects blank or over-long entries", () => {
    expect(settingsSchema.safeParse({ strategies: [""] }).success).toBe(false);
    expect(settingsSchema.safeParse({ strategies: ["x".repeat(41)] }).success).toBe(false);
  });
});

describe("cash holdings", () => {
  const cash = () => ({
    id: crypto.randomUUID(), ticker: "IBKR USD", type: "cash" as const,
    quantity: 23000, priceUsd: 1, valueUsd: 23000, asOf: "2026-07-01",
  });

  it("accepts a cash line as an ordinary holding", () => {
    expect(holdingSchema.safeParse(cash()).success).toBe(true);
  });

  it("accepts a draft containing cash", () => {
    const parsed = draftInputSchema.parse({ ...emptyDraft(), holdings: [cash()] });
    expect(parsed.holdings[0]!.type).toBe("cash");
  });

  it("still rejects an unknown holding type", () => {
    expect(holdingSchema.safeParse({ ...cash(), type: "bond" }).success).toBe(false);
  });
});

describe("quotableTypeSchema", () => {
  it("is the asset types a price provider can quote", () => {
    expect(quotableTypeSchema.options).toEqual(["stock", "etf", "crypto"]);
  });

  it("rejects cash", () => {
    expect(quotableTypeSchema.safeParse("cash").success).toBe(false);
  });

  it.each(["stock", "etf", "crypto"])("accepts %s", (t) => {
    expect(quotableTypeSchema.safeParse(t).success).toBe(true);
  });
});

describe("entrySchema initial amount and percentage", () => {
  const loan = (extra: object) => ({ ...entry("BRIAN"), ...extra });

  it("accepts an entry with neither or both", () => {
    expect(entrySchema.safeParse(loan({})).success).toBe(true);
    expect(entrySchema.safeParse(loan({ principalSgd: 5000, percent: 115.13, balanceSgd: 5756.5 })).success).toBe(true);
  });

  it("rejects only one of the pair", () => {
    expect(entrySchema.safeParse(loan({ principalSgd: 5000 })).success).toBe(false);
    expect(entrySchema.safeParse(loan({ percent: 115 })).success).toBe(false);
  });

  it("rejects negatives and a balance that does not match", () => {
    expect(entrySchema.safeParse(loan({ principalSgd: -1, percent: 100, balanceSgd: 0 })).success).toBe(false);
    expect(entrySchema.safeParse(loan({ principalSgd: 5000, percent: -1, balanceSgd: 0 })).success).toBe(false);
    expect(entrySchema.safeParse(loan({ principalSgd: 5000, percent: 115.13, balanceSgd: 9999 })).success).toBe(false);
  });
});

describe("loan start date", () => {
  const base = { id: crypto.randomUUID(), name: "MELVIN", balanceSgd: 100, asOf: "2026-11-27" };

  it("accepts an ISO date and rejects anything else", () => {
    expect(entrySchema.safeParse({ ...base, from: "2021-10-31" }).success).toBe(true);
    expect(entrySchema.safeParse({ ...base, from: "31/10/2021" }).success).toBe(false);
  });
});
