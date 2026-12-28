import { describe, expect, it } from "vitest";
import { holdingSchema } from "@shared/schema";
import { nameFromSearch } from "./holding-name";

describe("nameFromSearch", () => {
  it("uses the search result's name", () => {
    expect(nameFromSearch({ symbol: "AAPL", name: "Vanguard S&P 500 ETF", type: "etf", currency: "USD" })).toBe("Vanguard S&P 500 ETF");
  });

  it("cuts a long name to what the holding can store", () => {
    const name = nameFromSearch({ symbol: "XYZ", name: "A".repeat(120), type: "etf", currency: "USD" });
    expect(name).toHaveLength(80);
    const holding = {
      id: crypto.randomUUID(), ticker: "XYZ", type: "etf", quantity: 1, priceUsd: 1, valueUsd: 1,
      asOf: "2026-12-01", name,
    };
    expect(holdingSchema.safeParse(holding).success).toBe(true);
  });

  it("clears the name for a manual entry so a previous company's name isn't kept", () => {
    expect(nameFromSearch({ symbol: "XYZ", name: "Manual entry", type: "stock", currency: "USD" })).toBe("");
  });
});

describe("nameFromSearch drops legal endings", () => {
  const name = (n: string) => nameFromSearch({ symbol: "X", name: n, type: "stock", currency: "USD" });
  it.each([
    ["Amazon.com, Inc.", "Amazon.com"],
    ["Adobe Inc.", "Adobe"],
    ["Apple Inc", "Apple"],
    ["Mastercard Incorporated", "Mastercard"],
    ["Microsoft Corporation", "Microsoft"],
    ["NICE Ltd.", "NICE"],
    ["Alibaba Group Holding Limited", "Alibaba Group Holding"],
    ["ASML Holding N.V.", "ASML Holding"],
    ["Tencent Holdings Ltd UNS ADR", "Tencent Holdings"],
    ["Trip.com Group Limited ADR", "Trip.com Group"],
    ["Taiwan Semiconductor Manufacturing Company Limited", "Taiwan Semiconductor Manufacturing Company"],
    ["Snap Inc.", "Snap"],
  ])("%s → %s", (raw, short) => expect(name(raw)).toBe(short));

  it("leaves names without a legal ending alone", () => {
    expect(name("Bitcoin")).toBe("Bitcoin");
    expect(name("Vanguard S&P 500 ETF")).toBe("Vanguard S&P 500 ETF");
  });

  it("keeps the name if it is nothing but a legal ending", () => {
    expect(name("Limited")).toBe("Limited");
  });
});
