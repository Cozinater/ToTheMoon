# Share Portfolio Image Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Share image" button on the Portfolio page downloads a PNG listing each holding's name, ticker and % weight, with no money figures.

**Architecture:** Holdings gain an optional `name`, saved from the instrument search result. A pure function turns holdings into share rows (name, ticker, weight). A canvas renderer draws those rows into a PNG in the browser and triggers a download. A one-off script fills names into the existing draft.

**Tech Stack:** React 19, TypeScript, zod 4, Vitest (node env), Canvas 2D API, Hono server, DynamoDB.

**Spec:** `docs/superpowers/specs/2026-12-28-share-portfolio-image-design.md`

## Global Constraints

- The image never contains an absolute figure: no total, value, quantity or price.
- Weight = holding `valueUsd` / sum of all holdings' `valueUsd` (cash included), formatted with the existing `pct` helper in `src/lib/format.ts` (1 decimal place). Same numbers as the holdings table's "%" column.
- Cash rows: name column reads `Cash`, ticker column shows the cash line's own ticker.
- Rows sorted by weight, largest first.
- File name `portfolio-YYYY-MM.png` (current month). Image rendered at 2x.
- No new npm dependencies.
- The backfill is a one-off data write, never a default in code. Raymond runs it against deployed data.

## Review Focus

1. Fonts not loaded when the canvas draws → the image falls back to a system font. Expect the app's Sora/Manrope in the image (await `document.fonts.load` before drawing). Pinned in Task 3's screenshot check.
2. A long name ("Taiwan Semiconductor Manufacturing Co Ltd ADR") → expect it truncated with an ellipsis, not overlapping the ticker column. Pinned in Task 3's screenshot check.
3. A negative cash line → expect a negative % row, sorted last. Pinned in Task 1's tests.
4. Total of zero (every holding valued 0) → expect `–` in the weight column, not `NaN%`. Pinned in Task 1's tests.
5. A holding with no stored name → expect the ticker in the name column. Pinned in Task 1's tests.

---

### Task 1: Holding name field and share rows

**Files:**
- Modify: `shared/schema.ts` (holdingSchema, around line 20)
- Modify: `shared/schema.test.ts`
- Create: `src/features/portfolio/lib/share-rows.ts`
- Test: `src/features/portfolio/lib/share-rows.test.ts`

**Interfaces:**
- Produces: `holdingSchema` gains `name: z.string().min(1).max(80).optional()`.
- Produces: `type ShareRow = { name: string; ticker: string; weight: string }` and `shareRows(holdings: Holding[]): ShareRow[]` exported from `share-rows.ts`.

- [ ] **Step 1: Write the failing tests**

In `shared/schema.test.ts`: `holdingSchema` accepts a holding with `name: "Apple Inc"`, accepts one without `name`, rejects `name: ""` and an 81-character name.

In `share-rows.test.ts`, build holdings with a small factory and assert:

```ts
test("weights over the whole portfolio, cash included, largest first", () => {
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
test("missing name falls back to the ticker", ...)      // name: "VOO", ticker: "VOO"
test("negative cash shows a negative weight, sorted last", ...) // 110 stock + -10 cash → "110.0%", "-10.0%"
test("zero total shows a dash", ...)                     // all valueUsd 0 → weight "–"
test("rows carry no money fields", ...)                  // Object.keys(row) equals ["name","ticker","weight"]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run shared/schema.test.ts src/features/portfolio/lib/share-rows.test.ts`
Expected: FAIL. The share-rows module is not found and the name assertions fail.

- [ ] **Step 3: Implement**

Add `name` to `holdingSchema`. Implement `shareRows`: sort by `valueUsd` descending, cash name is `"Cash"`, otherwise `h.name ?? h.ticker`, weight is `total > 0 ? pct(v / total) : "–"` (same dash character as the holdings table).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run shared/schema.test.ts src/features/portfolio/lib/share-rows.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/schema.ts shared/schema.test.ts src/features/portfolio/lib/share-rows.ts src/features/portfolio/lib/share-rows.test.ts
git commit -m "feat: store an optional holding name and derive share rows"
```

### Task 2: Save the name from the add/edit form

**Files:**
- Modify: `src/features/portfolio/components/instrument-fields.tsx`

**Interfaces:**
- Consumes: `Holding.name` from Task 1.

- [ ] **Step 1: Add a Name field**

Add `const [name, setName] = useState("")`. When the form opens, set it from `props.initial?.name ?? ""`. In `handleSelect`, when a result is picked and its name is not `"Manual entry"`, set `name` to `r.name`. Render a labelled `Name` input (id `name`, placeholder `Company or coin name`) directly below the Instrument combobox. In `save()`, write `name: name.trim() || undefined`. Change `fromHolding` to use `name: h.name ?? h.ticker` so the combobox caption shows the stored name when editing.

- [ ] **Step 2: Verify in the app**

Run `npm test` and `npx tsc -b`. Expected: all tests pass and the types compile. Start the app on the worktree ports (5273/8788) and seed `.data/store.json`. Add AAPL through search and check that the Name box pre-fills with Apple's name. Save it, reopen it, and check that the name persisted. Add a manual-entry ticker, type a name, save it, and check that it persisted.

- [ ] **Step 3: Commit**

```bash
git add src/features/portfolio/components/instrument-fields.tsx
git commit -m "feat: save the instrument name with each holding"
```

### Task 3: Draw the image and add the button

**Files:**
- Create: `src/features/portfolio/lib/share-image.ts`
- Modify: `src/routes/portfolio.tsx` (PageHeader action, around line 115)

**Interfaces:**
- Consumes: `shareRows` and `ShareRow` from Task 1.
- Produces: `downloadShareImage(rows: ShareRow[], month: string): Promise<void>`, where `month` is `YYYY-MM`.

- [ ] **Step 1: Implement the renderer**

In `share-image.ts`, `downloadShareImage` does the following:
- Awaits `document.fonts.load` for `"600 32px 'Sora Variable'"` and `"400 16px 'Manrope Variable'"`.
- Creates a canvas 720 CSS px wide at scale 2, with height growing with the row count.
- Paints the app's dark palette (`--background` `#0d1a16`, `--foreground` `#f4ecdc`, `--primary` `#e8c069` for the title accent, `--muted-foreground` `#9db2a4` for the ticker and header, `--border` for row dividers).
- Draws the title "My portfolio" in Sora, the month label via the existing `monthLabel`, a header row (Name / Ticker / Weight, with the weight right-aligned), and one row per `ShareRow`.
- Truncates names with `…` to fit the name column by measuring with `measureText`.
- Calls `canvas.toBlob`, creates an object URL, and clicks a temporary `<a download="portfolio-YYYY-MM.png">`. Then it revokes the URL.

- [ ] **Step 2: Add the button**

In the Portfolio page header, add an outline button labelled `Share image` with lucide's `Share2` icon, before "Refresh prices". It is disabled when `draft.holdings.length === 0`. On click it calls `downloadShareImage(shareRows(draft.holdings), <current YYYY-MM>)`, using the existing month helper in `src/lib/month.ts` for the current month.

- [ ] **Step 3: Verify in the app**

Run `npm test`, `npx tsc -b` and `npm run lint`. Expected: all pass. Seed holdings that include a long name, a crypto, a cash line, a negative cash line and a holding with no name. Click "Share image" in a playwright-driven Chrome. Save the download and open the PNG. Check these points against Review Focus 1-5:
- The Sora title renders.
- The long name is truncated.
- The rows are in weight order.
- The negative cash row comes last.
- The holding with no name shows its ticker.
- No `$` appears anywhere.
- The image is 1440 px wide.

- [ ] **Step 4: Commit**

```bash
git add src/features/portfolio/lib/share-image.ts src/routes/portfolio.tsx
git commit -m "feat: download a share image of portfolio weights"
```

### Task 4: One-off name backfill script

**Files:**
- Create: `scripts/backfill-holding-names.ts`

**Interfaces:**
- Consumes: `DynamoStore` (`server/dynamo-store.ts`), `createMarketClient(...).search` (`server/market.ts`), `Holding.name` from Task 1.

- [ ] **Step 1: Write the script**

The script is run with `npx tsx scripts/backfill-holding-names.ts [--write]`. It does the following:
- Loads `server/.env` with `process.loadEnvFile`, the same way `server/dev.ts` does, to get `TWELVE_DATA_API_KEY`.
- Reads the draft from `new DynamoStore(process.env.TABLE_NAME ?? "tothemoon")`.
- For each non-cash holding without a `name`, calls `search(ticker)` and takes the first result whose `symbol` equals the ticker (case-insensitive) and whose `type` matches.
- Waits 8 seconds between searches to stay under Twelve Data's per-minute limit.
- Prints one line per holding: `AAPL → Apple Inc`, or `XYZ → no match, left as ticker`.
- Without `--write` it stops there (dry run). With `--write` it calls `putDraft` with the updated holdings and an `updatedAt` of now.

The header comment says this is a one-off backfill and the file can be deleted once it has been run.

- [ ] **Step 2: Verify locally**

The local dev server uses the file store, not DynamoDB. For the check, temporarily swap in `FileStore` (`server/file-store.ts`) and run the script against the seeded `.data/store.json` with `--write`. Expected: names appear in the JSON for matched tickers and the dry run prints the same mapping. Then revert the swap.

- [ ] **Step 3: Commit**

```bash
git add scripts/backfill-holding-names.ts
git commit -m "chore: add one-off script to backfill holding names"
```

- [ ] **Step 4: Hand over**

Give Raymond the commands in this order, all run from the main checkout:
1. `npm run build:lambda` and `terraform apply`, to deploy. The server must deploy first. Its draft validation uses a zod object, which silently drops keys it doesn't know, so an old server would erase `name` on the next save from the app.
2. `npx tsx scripts/backfill-holding-names.ts`, a dry run that only reviews the mapping.
3. `npx tsx scripts/backfill-holding-names.ts --write`, using his AWS credentials.
