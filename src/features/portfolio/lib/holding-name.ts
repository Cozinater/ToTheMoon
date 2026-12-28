import type { SearchResult } from "../types";

/** Longest name a holding can store (see holdingSchema). */
const MAX_NAME = 80;

/**
 * The name to put in the form's Name box when an instrument is picked. A manual entry
 * has no real name, so the box is cleared rather than keeping the previous company's.
 */
export function nameFromSearch(r: SearchResult): string {
  return r.name === "Manual entry" ? "" : r.name.slice(0, MAX_NAME);
}
