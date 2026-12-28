# Share portfolio as an image

## Intent

Raymond wants to show friends what he holds and how the portfolio is split, without
revealing how much money is in it. A button on the Portfolio page downloads a PNG with
one row per holding: name, ticker, and % weight. No dollar amounts, quantities or prices
appear anywhere in the image.

## Goals

- One click on the Portfolio page produces a PNG download.
- Each row shows the company name (stocks, ETFs) or coin name (crypto), the ticker, and
  the holding's share of the whole portfolio, cash included.
- Cash lines appear as rows too, named "Cash" with their own label (e.g. "USD"), so
  friends can see how much of the portfolio is sitting in cash.
- Rows are sorted by weight, largest first.

## Non-goals

- Sharing links, social posts, or a hosted page. The output is only a file.
- Closed months in the history. The image covers the current portfolio only.

## Anti-goals

- Any absolute figure in the image, including the total, a value, a quantity or a price.
  If the image lets someone work out the portfolio size, the feature has failed.

## Approaches

1. **Store the name on each holding (picked).** When a ticker is picked in search, the
   name that search already shows is saved with the holding. Existing holdings get their
   names filled in once. Exporting is instant and makes no network calls.
2. Look up the names at export time. Nothing stored changes, but every click spends one
   search per holding against the same API limit that "Refresh prices" hits.
3. Ticker only. This is the simplest, but it isn't what was asked for.

Raymond picked 1.

## Design

- **Holding record.** It gets an optional name field. The add/edit form saves the name from
  the picked search result. A manual entry has no name, so the form gets an editable
  name box that is pre-filled from search and can be typed into for manual entries or
  corrections.
- **Existing holdings.** A one-off data write fills in names for holdings in the current
  draft by searching each ticker and taking the exact symbol and type match. This is not
  a default in code. Any holding still without a name shows the ticker alone in the image.
- **The image.** It is drawn directly on a canvas in the browser, so no new dependency is
  needed. It has a title ("My portfolio"), the month, a three-column table, and the
  app's fonts and colours. The weights are the same numbers as the holdings table's "%"
  column (each line's value over the whole portfolio, same rounding). A negative cash
  line (a margin debit) shows a negative %, as it does in the table.
- **Button.** A "Share image" button sits next to "Refresh prices" and is disabled when
  there are no holdings. The file is named `portfolio-YYYY-MM.png`.

## Left to the builder

- Exact visual layout, image width, and retina scaling (render at 2x).
- How the one-off name backfill is run against the deployed store (Raymond runs
  anything that touches deployed data).
