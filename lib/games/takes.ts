import type { Line, Take } from "@gt/domain/game";
import { lineHash } from "@gt/domain/gameText";

import { billedChars } from "../producers/gameLines.ts";

// A TAKE'S STALENESS IS DERIVED, never stored: a take records the hash of the words and direction it was spoken from
// (`textHash`), and its line, edited since, hashes to another; the old takes stay, read as stale. A take made before E1
// carries no hash and is read by the characters it was billed for (direction tags included, lib/producers/gameLines.ts
// `billedChars`), so an edit that keeps the exact billed length still reads as current there.

/** A take is stale when the line, as it reads now, is not what the take was spoken from. */
export function takeIsStale(line: Pick<Line, "text" | "direction">, take: Pick<Take, "chars" | "textHash">): boolean {
  return take.textHash === undefined ? take.chars !== billedChars(line) : take.textHash !== lineHash(line);
}
