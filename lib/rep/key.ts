// STUB (spark robot-repertory WP0): final signatures, filled by WP4.
import { RepError } from "./types.ts";

export const KEY_COLOUR = "#00ff00";

/** A card drawn on the key colour, keyed to alpha, spill removed, trimmed to the figure. */
export async function keyCard(_png: Buffer, _o: { readonly key?: string } = {}): Promise<{ readonly png: Buffer; readonly width: number; readonly height: number }> {
  throw new RepError("keyCard is not built yet.");
}
