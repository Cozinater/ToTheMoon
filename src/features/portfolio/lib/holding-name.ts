import type { SearchResult } from "../types";

/** Longest name a holding can store (see holdingSchema). */
const MAX_NAME = 80;

/** Legal-form and listing words that trail a company name ("Adobe Inc.", "Tencent Holdings Ltd UNS ADR"). */
const LEGAL_ENDING = /[\s,]+(inc\.?|incorporated|corp\.?|corporation|ltd\.?|limited|plc|n\.v\.|s\.a\.|ag|se|adr|uns)$/i;

/** "Amazon.com, Inc." becomes "Amazon.com". A name that is only a legal word is kept as it is. */
function dropLegalEndings(name: string): string {
  let short = name.trim();
  for (let next = short.replace(LEGAL_ENDING, ""); next !== short && next !== ""; next = short.replace(LEGAL_ENDING, "")) {
    short = next;
  }
  return short;
}

/**
 * The name to put in the form's Name box when an instrument is picked. A manual entry
 * has no real name, so the box is cleared rather than keeping the previous company's.
 */
export function nameFromSearch(r: SearchResult): string {
  return r.name === "Manual entry" ? "" : dropLegalEndings(r.name).slice(0, MAX_NAME);
}
