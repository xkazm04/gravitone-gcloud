// STUB (spark robot-repertory WP0): final signatures, filled by WP2.
import { RepError, type Kit, type Sketch } from "./types.ts";

/** How many tones a caption gets. */
export function syllables(_text: string): number {
  throw new RepError("syllables is not built yet.");
}
/** The whole sketch's tone speech as one 48 kHz mono WAV, `sketch.seconds` long. Same input, same bytes. */
export function toneSpeech(_sketch: Sketch, _kit: Kit): Buffer {
  throw new RepError("toneSpeech is not built yet.");
}
