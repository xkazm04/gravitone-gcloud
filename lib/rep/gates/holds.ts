// GATE `holds`: nothing stands still that the sketch did not say stands still. Two halves:
//  - the picture: ffmpeg freezedetect finds no frozen stretch of 0.4 s or more outside a DECLARED hold;
//  - the data: no two consecutive beats (any `who`) sit more than 3 s apart unless the earlier one declares a
//    hold - the owner's note on a dead tableau, checked before a frame is drawn.
//
// THE NOISE THRESHOLD IS -60 dB, measured 2026-12-06 on x264 material (ffmpeg 2025-02-17 gyan build):
//  - a 1080x1920 30 fps testsrc2 clip whose last 1.5 s is one cloned frame, encoded ultrafast and again at
//    medium crf 28: -60 dB and -50 dB both report the freeze from 4.467 s (the frame that was cloned); -70 dB
//    reports it 0.23 s late on the ultrafast encode (the codec is still settling the still), so it would
//    under-measure a hold; -40 dB and -30 dB call the MOVING first 3.2 s of testsrc2 frozen.
//  - the studio's own films (a still with drifting particles, 275 kb/s; a cover proof with one moving element):
//    at -60 dB the particle film reads frozen for 2.4 s and 3.7 s. freezedetect is a mean difference over the
//    whole frame, so a small mover on a still ground IS a freeze to it. That is the side this gate should err on.

import type { Beat, GateResult, Sketch } from "../types.ts";
import type { Stretch } from "./holes.ts";
import { ffmpegNull, sec, verdict, why, type Runner } from "./run.ts";

export const FREEZE_NOISE = "-60dB";
/** A frozen stretch this long or longer has to be declared. */
export const FREEZE_MIN_S = 0.4;
/** A declared hold covers a freeze that starts this close to the beat's `t`. */
export const HOLD_START_WINDOW_S = 0.2;
/** The freeze is measured from the frame BEFORE the hold's first new frame, and to a frame edge: two frames. */
export const HOLD_SLACK_S = 2 / 30;
/** The longest two consecutive beats may sit apart with no hold declared (the dead tableau). */
export const BEAT_GAP_MAX_S = 3;

/** freezedetect's lines. A freeze that runs to the end of the file has a start and no end: it ends at `fileSeconds`. */
export function parseFreezes(stderr: string, fileSeconds: number): Stretch[] {
  const out: Stretch[] = [];
  let open: number | undefined;
  for (const m of stderr.matchAll(/freezedetect\.freeze_(start|end):\s*([\d.]+)/g)) {
    const at = Number(m[2]);
    if (m[1] === "start") open = at;
    else if (open !== undefined) {
      out.push({ start: open, seconds: at - open });
      open = undefined;
    }
  }
  if (open !== undefined) out.push({ start: open, seconds: Math.max(0, fileSeconds - open) });
  return out;
}

/** `Duration: 00:00:06.00` of ffmpeg's input banner, in seconds. */
export function parseDuration(stderr: string): number | undefined {
  const m = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(stderr);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined;
}

/** Is this freeze one a beat declared: it starts within the window of the beat's `t` and is no longer than its `hold`. */
export const declared = (f: Stretch, beats: readonly Beat[]): boolean =>
  beats.some((b) => b.hold !== undefined && Math.abs(f.start - b.t) <= HOLD_START_WINDOW_S + 1e-6 && f.seconds <= b.hold + HOLD_SLACK_S + 1e-6);

/** From the data alone: every pair of consecutive beats further apart than the cap, the earlier one declaring no hold. */
export function beatGaps(sketch: Sketch): { readonly fails: string[]; readonly longest: number } {
  const beats = [...sketch.beats].sort((a, b) => a.t - b.t);
  const fails: string[] = [];
  let longest = 0;
  for (let i = 0; i + 1 < beats.length; i++) {
    const a = beats[i]!;
    const gap = beats[i + 1]!.t - a.t;
    // Beats at the same `t` are one moment: the hold may sit on any of them.
    const held = beats.some((b) => b.t === a.t && b.hold !== undefined);
    if (gap > longest) longest = gap;
    if (gap > BEAT_GAP_MAX_S + 1e-6 && !held) fails.push(`no beat for ${sec(gap)} after ${sec(a.t)}, no hold declared`);
  }
  return { fails, longest };
}

export async function holdsGate(sketch: Sketch, file: string, run: Runner): Promise<GateResult> {
  const gaps = beatGaps(sketch);
  const fails = [...gaps.fails];
  const unmeasured: string[] = [];
  let longest = 0;
  let holds = 0;
  try {
    const stderr = await ffmpegNull(run, file, ["-an", "-vf", `freezedetect=n=${FREEZE_NOISE}:d=${FREEZE_MIN_S}`]);
    for (const f of parseFreezes(stderr, parseDuration(stderr) ?? sketch.seconds)) {
      if (f.seconds < FREEZE_MIN_S - 1e-6) continue;
      if (declared(f, sketch.beats)) {
        holds++;
        continue;
      }
      if (f.seconds > longest) longest = f.seconds;
      fails.push(`still for ${sec(f.seconds)} from ${sec(f.start)}, no hold declared`);
    }
  } catch (e) {
    unmeasured.push(`the picture was not read: ${why(e)}`);
  }
  if (fails.length > 0 && unmeasured.length === 0) fails.push(`longest undeclared still ${sec(longest)}`);
  return verdict("holds", fails, unmeasured, `longest undeclared still ${sec(longest)} (under ${FREEZE_MIN_S} s), ${holds} declared hold${holds === 1 ? "" : "s"} stood, longest beat gap ${sec(gaps.longest)}`);
}
