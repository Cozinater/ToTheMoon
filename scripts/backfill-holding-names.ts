/**
 * ONE-OFF BACKFILL: fills in the company/coin name on holdings in the current draft that
 * were saved before holdings stored a name. Delete this file once it has been run.
 *
 *   npx tsx scripts/backfill-holding-names.ts                    # dry run against DynamoDB
 *   npx tsx scripts/backfill-holding-names.ts --write            # save the names
 *   npx tsx scripts/backfill-holding-names.ts --file .data/store.json [--write]   # local file store
 *
 * Needs TWELVE_DATA_API_KEY (read from server/.env) and, for DynamoDB, AWS credentials.
 * Only the draft is touched; closed months keep their holdings as they were.
 */
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { DynamoStore } from "../server/dynamo-store.ts";
import { FileStore } from "../server/file-store.ts";
import { createMarketClient } from "../server/market.ts";
import type { SnapshotStore } from "../server/store.ts";

try { process.loadEnvFile(fileURLToPath(new URL("../server/.env", import.meta.url))); } catch { /* no .env */ }
process.env.AWS_REGION ??= "ap-southeast-1";

const args = process.argv.slice(2);
const write = args.includes("--write");
const fileIdx = args.indexOf("--file");
const store: SnapshotStore = fileIdx >= 0
  ? new FileStore(resolve(args[fileIdx + 1]))
  : new DynamoStore(process.env.TABLE_NAME ?? "tothemoon");

const twelveDataKey = process.env.TWELVE_DATA_API_KEY ?? "";
if (!twelveDataKey) throw new Error("TWELVE_DATA_API_KEY is not set (server/.env)");
const market = createMarketClient({ twelveDataKey });

// Twelve Data's free plan allows 8 requests a minute; one search every 8s stays under it.
const PAUSE_MS = 8000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const draft = await store.getDraft();
if (!draft) {
  console.log("No draft found; nothing to do.");
  process.exit(0);
}

const todo = draft.holdings.filter((h) => h.type !== "cash" && !h.name);
console.log(`${todo.length} holding(s) without a name${write ? "" : " (dry run, nothing will be saved)"}`);

const names = new Map<string, string>();
for (const [i, h] of todo.entries()) {
  if (i > 0) await sleep(PAUSE_MS);
  try {
    const results = await market.search(h.ticker);
    const match = results.find((r) => r.symbol.toUpperCase() === h.ticker.toUpperCase() && r.type === h.type);
    if (match) {
      names.set(h.id, match.name.slice(0, 80));
      console.log(`${h.ticker} → ${match.name}`);
    } else {
      console.log(`${h.ticker} → no match, left as ticker`);
    }
  } catch (err) {
    console.log(`${h.ticker} → search failed (${err instanceof Error ? err.message : err}), left as ticker`);
  }
}

if (write && names.size > 0) {
  await store.putDraft({
    ...draft,
    holdings: draft.holdings.map((h) => (names.has(h.id) ? { ...h, name: names.get(h.id) } : h)),
    updatedAt: new Date().toISOString(),
  });
  console.log(`Saved ${names.size} name(s).`);
} else if (!write) {
  console.log("Dry run finished. Re-run with --write to save.");
}
