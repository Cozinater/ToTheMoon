import { describe, expect, it } from "vitest";
import { holdingSchema } from "@shared/schema";
import { nameFromSearch } from "./holding-name";

describe("nameFromSearch", () => {
  it("uses the search result's name", () => {
    expect(nameFromSearch({ symbol: "AAPL", name: "Apple Inc", type: "stock", currency: "USD" })).toBe("Apple Inc");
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
