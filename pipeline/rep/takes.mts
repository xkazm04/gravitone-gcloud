// STUB (spark robot-repertory WP0): final signatures, filled by WP2.
import { RepError, type SoundTake } from "../../lib/rep/types.ts";

/** The sound proof: the sketch four ways, `sketches/<id>/takes/<take>.mp4`. */
export async function soundTakes(_sketch: string): Promise<Readonly<Record<SoundTake, string>>> {
  throw new RepError("soundTakes is not built yet.");
}
/** The sketch's full mix (bed, tone speech, hits) muxed onto its animatic: `sketches/<id>/short.mp4`. */
export async function mixSketch(_sketch: string): Promise<string> {
  throw new RepError("mixSketch is not built yet.");
}
