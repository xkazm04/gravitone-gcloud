// STUB (spark robot-repertory WP0): final signatures, filled by WP2.
import { RepError, type ShelfEntry, type ShelfKind } from "./types.ts";

export async function readShelf(): Promise<readonly ShelfEntry[]> {
  throw new RepError("readShelf is not built yet.");
}
/** Copies `from` onto the shelf as a 48 kHz WAV, measures it, records it. Refuses a sound with no source or licence. */
export async function addSound(_o: { readonly id: string; readonly from: string; readonly kind: ShelfKind; readonly source: string; readonly licence: string }): Promise<ShelfEntry> {
  throw new RepError("addSound is not built yet.");
}
