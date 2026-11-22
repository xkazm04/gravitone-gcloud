import type { Line, Take } from "@gt/domain/game";

import { billedChars } from "../producers/gameLines.ts";

// A TAKE'S STALENESS IS DERIVED, never stored: a take records the characters billed for the text as sent (direction tags
// included, lib/producers/gameLines.ts `billedChars`); a line whose words or direction were edited since bills another
// count, and its old takes stay, read as stale. The S1 Take carries no text hash, so an edit that keeps the exact
// billed length reads as current - the one blind spot of the count.

/** A take is stale when the line, as it reads now, would bill another character count than the take was billed for. */
export function takeIsStale(line: Pick<Line, "text" | "direction">, take: Pick<Take, "chars">): boolean {
  return take.chars !== billedChars(line);
}
