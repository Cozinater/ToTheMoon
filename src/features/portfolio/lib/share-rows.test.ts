import { describe, expect, it } from "vitest";
import type { Holding } from "@shared/schema";
import { shareRows } from "./share-rows";

const h = (over: Partial<Holding> & Pick<Holding, "ticker" | "type" | "valueUsd">): Holding => ({
  id: crypto.randomUUID(),
  quantity: 1,
  priceUsd: over.valueUsd,
  asOf: "2026-12-01",
  ...over,
});

describe("shareRows", () => {
  it("weights over the whole portfolio, cash included, largest first", () => {
    const rows = shareRows([
      h({ ticker: "AAPL", type: "stock", name: "Apple Inc", valueUsd: 300 }),
      h({ ticker: "USD", type: "cash", valueUsd: 100 }),
      h({ ticker: "BTC", type: "crypto", name: "Bitcoin", valueUsd: 600 }),
    ]);
    expect(rows).toEqual([
      { name: "Bitcoin", ticker: "BTC", weight: "60.0%" },
      { name: "Apple Inc", ticker: "AAPL", weight: "30.0%" },
      { name: "Cash", ticker: "USD", weight: "10.0%" },
    ]);
  });

  it("falls back to the ticker when a holding has no name", () => {
    expect(shareRows([h({ ticker: "VOO", type: "etf", valueUsd: 50 })]))
      .toEqual([{ name: "VOO", ticker: "VOO", weight: "100.0%" }]);
  });

  it("shows negative cash as a negative weight, sorted last", () => {
    const rows = shareRows([
      h({ ticker: "IBKR", type: "cash", valueUsd: -10 }),
      h({ ticker: "NVDA", type: "stock", name: "NVIDIA Corp", valueUsd: 110 }),
    ]);
    expect(rows.map((r) => [r.ticker, r.weight])).toEqual([["NVDA", "110.0%"], ["IBKR", "-10.0%"]]);
  });

  it("shows a dash when the portfolio total is zero", () => {
    const rows = shareRows([h({ ticker: "AAA", type: "stock", valueUsd: 0 })]);
    expect(rows[0].weight).toBe("–");
  });

  it("carries no money fields", () => {
    const [row] = shareRows([h({ ticker: "AAPL", type: "stock", name: "Apple Inc", valueUsd: 300 })]);
    expect(Object.keys(row).sort()).toEqual(["name", "ticker", "weight"]);
  });
});
