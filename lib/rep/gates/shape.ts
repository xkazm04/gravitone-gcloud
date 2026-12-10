// GATE `shape`: the encoded file is the frame the channel takes - 1080x1920, 30 fps, one picture, as long as the
// sketch says, and a Short (3..180 s). Before this gate the repo checked "portrait and <= 180 s" and nothing else.
// lib/reel/encode.ts `probeMedia` gives neither the rate nor the stream count, so ffprobe is asked here.

import { REP_FPS, REP_HEIGHT, REP_WIDTH, type GateResult, type Sketch } from "../types.ts";
import { probe, result, sec, verdict, why, type Runner } from "./run.ts";

export const SHAPE_MIN_S = 3;
export const SHAPE_MAX_S = 180;
/** How far the file's length may sit from `sketch.seconds`: three frames at 30 fps. */
export const SHAPE_SECONDS_TOLERANCE = 0.1;

export async function shapeGate(sketch: Sketch, file: string, run: Runner): Promise<GateResult> {
  let p;
  try {
    p = await probe(run, file);
  } catch (e) {
    return result("shape", "unmeasured", why(e));
  }
  const fails: string[] = [];
  if (p.video.length !== 1) fails.push(`${p.video.length} video streams, not 1`);
  const v = p.video[0];
  // The picture's own length where the container records it: a muxed AAC track runs a few ms past the last frame.
  const seconds = v?.seconds ?? p.seconds;
  if (v !== undefined) {
    if (v.width !== REP_WIDTH || v.height !== REP_HEIGHT) fails.push(`${v.width}x${v.height}, not ${REP_WIDTH}x${REP_HEIGHT}`);
    if (!(Math.abs(v.fps - REP_FPS) < 0.01)) fails.push(`${Number.isFinite(v.fps) ? Number(v.fps.toFixed(3)) : "no"} fps, not ${REP_FPS}`);
  }
  if (Math.abs(seconds - sketch.seconds) > SHAPE_SECONDS_TOLERANCE) fails.push(`${sec(seconds)} long, the sketch says ${sec(sketch.seconds)}`);
  if (seconds < SHAPE_MIN_S || seconds > SHAPE_MAX_S) fails.push(`${sec(seconds)} is outside ${SHAPE_MIN_S}..${SHAPE_MAX_S} s`);
  return verdict("shape", fails, [], `${REP_WIDTH}x${REP_HEIGHT}, ${REP_FPS} fps, ${sec(seconds)}, 1 video stream`);
}
