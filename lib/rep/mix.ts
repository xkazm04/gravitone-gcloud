// STUB (spark robot-repertory WP0): final signatures, filled by WP2.
import { RepError, type Track } from "./types.ts";

export const MIX_LUFS = -14;
export const MIX_TRUE_PEAK_DB = -1.5;

/** Tracks placed at their offsets, summed, levelled to MIX_LUFS, written as a 48 kHz stereo WAV `seconds` long. */
export async function mixTracks(_tracks: readonly Track[], _seconds: number, _out: string): Promise<{ readonly lufs: number; readonly peakDb: number }> {
  throw new RepError("mixTracks is not built yet.");
}
/** The picture of `video` with `wav` as its only sound, written to `out` (video stream copied). */
export async function muxSound(_video: string, _wav: string, _out: string): Promise<void> {
  throw new RepError("muxSound is not built yet.");
}
