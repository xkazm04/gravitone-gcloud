import { err, ok, type Result } from "@gt/domain/errors";

import type { Spawn } from "../foundry/scout/ingest";
import { PREVIEW_LEVEL } from "./voiceDesign";

// ONE GAIN FOR ONE VOICE (spark game-engine WP-V). A slate's candidates are compared at one level, or the loudest wins;
// levelling every CLIP to that level would break the other comparison, since a hushed line brought up to the plain one is
// no longer hushed. So the plain line is measured, the gain that brings IT to the target is read off, and every clip of
// that voice gets the same gain. A limiter holds the peaks, and is the only thing that touches dynamics.
// (./voiceDesign.ts `levelPreview` is the other case: one clip, one voice.)

const LIMITS = { timeoutMs: 60_000, maxBuffer: 8 * 1024 * 1024 };
/** ebur128 answers its floor for silence. */
const SILENT_LUFS = -69;
const PEAK = (10 ** (PREVIEW_LEVEL.truePeakDb / 20)).toFixed(3);

export type LevelTool = { readonly spawn: Spawn; readonly ffmpeg: string };

/** The integrated loudness in ebur128's closing summary. */
export function integratedOf(stderr: string): number | undefined {
  const m = /Integrated loudness:\s+I:\s+(-?\d+(?:\.\d+)?) LUFS/.exec(stderr.slice(Math.max(0, stderr.lastIndexOf("Summary:"))));
  return m === null ? undefined : Number(m[1]);
}

/** The gain, in dB, that brings `plain` to the audition level. */
export async function gainOf(tool: LevelTool, plain: string): Promise<Result<number>> {
  const r = await tool.spawn(tool.ffmpeg, ["-hide_banner", "-nostats", "-i", plain, "-af", "ebur128=framelog=quiet", "-f", "null", "-"], LIMITS);
  if (!r.ok) return err("unavailable", `ffmpeg could not measure a clip: ${r.error}`);
  const lufs = integratedOf(r.stderr);
  if (lufs === undefined || lufs <= SILENT_LUFS) return err("unavailable", "the plain line has no measurable loudness; it may be silent");
  return ok(Math.round((PREVIEW_LEVEL.lufs - lufs) * 10) / 10);
}

/** `input` at `gain`, written to `output`; answers the loudness of what was written. */
export async function applyGain(tool: LevelTool, input: string, output: string, gain: number): Promise<Result<{ readonly lufs: number }>> {
  const chain = `volume=${gain}dB,alimiter=limit=${PEAK}:level=false,ebur128=framelog=quiet`;
  const r = await tool.spawn(tool.ffmpeg, ["-hide_banner", "-nostats", "-y", "-i", input, "-af", chain, "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k", output], LIMITS);
  if (!r.ok) return err("unavailable", `ffmpeg could not level a clip: ${r.error}`);
  const lufs = integratedOf(r.stderr);
  return lufs === undefined ? err("unavailable", "ffmpeg levelled a clip and reported no loudness") : ok({ lufs });
}
