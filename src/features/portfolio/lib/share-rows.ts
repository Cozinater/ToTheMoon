import type { Holding } from "@shared/schema";
import { pct } from "@/lib/format";
import { isCash } from "./cash";

/** One line of the shareable image. Deliberately has no money fields. */
export type ShareRow = { name: string; ticker: string; weight: string };

/**
 * Each holding's share of the whole portfolio (cash included), largest first.
 * Same weights as the holdings table's "%" column.
 */
export function shareRows(holdings: Holding[]): ShareRow[] {
  const total = holdings.reduce((acc, h) => acc + h.valueUsd, 0);
  return [...holdings]
    .sort((a, b) => b.valueUsd - a.valueUsd)
    .map((h) => ({
      name: isCash(h) ? "Cash" : h.name ?? h.ticker,
      ticker: h.ticker,
      weight: total > 0 ? pct(h.valueUsd / total) : "–",
    }));
}
