import { monthLabel } from "@/lib/format";
import type { ShareRow } from "./share-rows";

// The app's dark palette (App.css tokens), so the image looks like the Portfolio page.
const BG = "#0d1a16";
const SURFACE = "#132420";
const FG = "#f4ecdc";
const PRIMARY = "#e8c069";
const MUTED = "#9db2a4";
const BORDER = "rgba(55, 84, 76, 0.55)";

const DISPLAY = "'Sora Variable', ui-sans-serif, system-ui, sans-serif";
const SANS = "'Manrope Variable', ui-sans-serif, system-ui, sans-serif";

const WIDTH = 720;
const SCALE = 2;
const PAD = 40; // outer margin around the card
const INSET = 32; // padding inside the card
const ROW_H = 48;
const HEADER_TOP = 132; // card-relative y where the column header starts
const TICKER_W = 150;
const WEIGHT_W = 90;
const GAP = 24;

/** Shortens `text` with an ellipsis until it fits `max` pixels in the current font. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function draw(rows: ShareRow[], month: string): HTMLCanvasElement {
  const cardH = HEADER_TOP + 36 + rows.length * ROW_H + INSET - 8;
  const height = PAD * 2 + cardH;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser");
  ctx.scale(SCALE, SCALE);

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.fillStyle = SURFACE;
  ctx.beginPath();
  ctx.roundRect(PAD, PAD, WIDTH - PAD * 2, cardH, 24);
  ctx.fill();

  const left = PAD + INSET;
  const right = WIDTH - PAD - INSET;
  const tickerX = right - WEIGHT_W - GAP - TICKER_W;
  const nameW = tickerX - GAP - left;
  const top = PAD + INSET;

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = PRIMARY;
  ctx.font = `600 12px ${SANS}`;
  ctx.fillText("PORTFOLIO WEIGHTS", left, top + 12);
  ctx.fillStyle = FG;
  ctx.font = `600 32px ${DISPLAY}`;
  ctx.fillText("My portfolio", left, top + 52);
  ctx.fillStyle = MUTED;
  ctx.font = `400 15px ${SANS}`;
  ctx.fillText(monthLabel(month), left, top + 78);

  const headerY = PAD + HEADER_TOP;
  ctx.font = `600 12px ${SANS}`;
  ctx.fillText("NAME", left, headerY + 16);
  ctx.fillText("TICKER", tickerX, headerY + 16);
  ctx.textAlign = "right";
  ctx.fillText("WEIGHT", right, headerY + 16);

  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  rows.forEach((row, i) => {
    const y = headerY + 36 + i * ROW_H;
    ctx.beginPath();
    ctx.moveTo(left, y + 0.5);
    ctx.lineTo(right, y + 0.5);
    ctx.stroke();
    const baseline = y + ROW_H / 2 + 5;

    ctx.textAlign = "left";
    ctx.fillStyle = FG;
    ctx.font = `500 15px ${SANS}`;
    ctx.fillText(fit(ctx, row.name, nameW), left, baseline);
    ctx.fillStyle = MUTED;
    ctx.font = `600 14px ${SANS}`;
    ctx.fillText(fit(ctx, row.ticker, TICKER_W), tickerX, baseline);
    ctx.textAlign = "right";
    ctx.fillStyle = FG;
    ctx.font = `600 15px ${SANS}`;
    ctx.fillText(row.weight, right, baseline);
  });

  return canvas;
}

/**
 * Draws the rows as a PNG and downloads it as `portfolio-YYYY-MM.png`.
 * `month` is "YYYY-MM". The image only ever sees ShareRow, which has no money fields.
 */
export async function downloadShareImage(rows: ShareRow[], month: string): Promise<void> {
  // Canvas text silently falls back to a system font if the web font isn't loaded yet.
  await Promise.all([
    document.fonts.load(`600 32px 'Sora Variable'`),
    document.fonts.load(`400 16px 'Manrope Variable'`),
    document.fonts.load(`600 16px 'Manrope Variable'`),
  ]);
  const canvas = draw(rows, month);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Couldn't create the image");
  saveBlob(blob, `portfolio-${month}.png`);
}

/** Downloads `blob` as `filename` through a temporary link. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari can cancel a download whose URL is revoked in the same tick as the click.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
