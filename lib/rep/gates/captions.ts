// GATE `captions`: a caption stays up long enough to be read and is short enough to fit. From the sketch alone -
// the stage draws captions on a canvas, so there is no rendered text to measure; a pass says exactly that and
// does not claim legibility was measured (the legibility law of the screens is a DOM measurement, not this).

import type { GateResult, Sketch } from "../types.ts";
import { sec, verdict } from "./run.ts";

/** The least a caption stays up, however short. */
export const CAPTION_MIN_S = 1.2;
/** Reading time a word. */
export const CAPTION_S_PER_WORD = 0.35;
/** Two lines at 44 px on a 1080 px frame. */
export const CAPTION_MAX_CHARS = 60;

export const words = (say: string): number => say.trim().split(/\s+/).filter((w) => w !== "").length;

export function captionsGate(sketch: Sketch): GateResult {
  const says = sketch.beats.filter((b) => b.say !== undefined && b.say.trim() !== "").sort((a, b) => a.t - b.t);
  if (says.length === 0) return verdict("captions", [], [], "no caption in the sketch");
  const fails: string[] = [];
  let shortest = Infinity;
  says.forEach((b, i) => {
    const say = b.say!.trim();
    const until = says[i + 1]?.t ?? sketch.seconds;
    const up = until - b.t;
    const need = Math.max(CAPTION_MIN_S, CAPTION_S_PER_WORD * words(say));
    if (up < shortest) shortest = up;
    if (up < need - 1e-6) fails.push(`the caption at ${sec(b.t)} is up ${sec(up)}, ${words(say)} word${words(say) === 1 ? "" : "s"} need ${sec(need)}`);
    if (say.length > CAPTION_MAX_CHARS) fails.push(`the caption at ${sec(b.t)} is ${say.length} characters, over ${CAPTION_MAX_CHARS}`);
  });
  return verdict("captions", fails, [], `${says.length} caption${says.length === 1 ? "" : "s"}, the shortest up ${sec(shortest)}; timing and length from the sketch; drawn size is the stage's constant`);
}
