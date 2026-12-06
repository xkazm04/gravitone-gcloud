// STUB (spark robot-repertory WP0): final signatures, filled by WP4.
import { RepError, type ImageTurn } from "./types.ts";

/** The image turns the week may use; REP_TURN_CAP overrides. */
export const TURN_CAP_DEFAULT = 300;

export async function readTurns(): Promise<readonly ImageTurn[]> {
  throw new RepError("readTurns is not built yet.");
}
/** One pose card: the cast member's identity block verbatim, then `state` as its own sentence; keyed and filed. */
export async function drawCard(_o: { readonly cast: string; readonly pose: string; readonly skin: string; readonly state: string; readonly style?: string; readonly sketch?: string }): Promise<{ readonly file: string }> {
  throw new RepError("drawCard is not built yet.");
}
