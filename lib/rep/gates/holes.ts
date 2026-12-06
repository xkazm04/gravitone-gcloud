// GATE `holes`: no black stretch. A plate that did not load or a card that keyed to nothing shoots as black, and
// every other gate stays green over it; ffmpeg's blackdetect had only ever been run by hand in this repo.

import type { GateResult } from "../types.ts";
import { ffmpegNull, result, sec, verdict, why, type Runner } from "./run.ts";

/** A black stretch this long or longer fails: six frames at 30 fps, long enough to be seen as a hole. */
export const HOLE_MIN_S = 0.2;
/** A pixel at or under this luma share counts as black (blackdetect's default; the stage's ground is not black). */
export const HOLE_PIX_TH = 0.1;

export interface Stretch {
  readonly start: number;
  readonly seconds: number;
}

/** blackdetect's lines: `black_start:2.5 black_end:3.5 black_duration:1`. */
export function parseBlack(stderr: string): Stretch[] {
  return [...stderr.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)/g)].map((m) => ({ start: Number(m[1]), seconds: Number(m[3]) }));
}

export async function holesGate(file: string, run: Runner): Promise<GateResult> {
  let stderr: string;
  try {
    stderr = await ffmpegNull(run, file, ["-an", "-vf", `blackdetect=d=${HOLE_MIN_S}:pix_th=${HOLE_PIX_TH.toFixed(2)}`]);
  } catch (e) {
    return result("holes", "unmeasured", why(e));
  }
  const black = parseBlack(stderr).filter((b) => b.seconds >= HOLE_MIN_S - 1e-6);
  return verdict(
    "holes",
    black.map((b) => `black for ${sec(b.seconds)} from ${sec(b.start)}`),
    [],
    `no black stretch of ${HOLE_MIN_S} s or more`,
  );
}
