// THE A/B AT MATCHED LOUDNESS (registry generated-music-acceptance, loudness-and-peak-acceptance: the louder of two
// versions reads as the better one, so a before/after is heard level). Pure, zod-free: the server computes the view's
// `matched` with it and a client may turn a gain into a volume with it.

import type { Loudness } from "./view.ts";

/** What playing a side at `gain` dB does to its integrated level, to the hundredth of a dB. */
const r2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * The gain per side that plays both at the quieter one's integrated loudness: the louder side attenuated by the
 * difference, the quieter left alone, both <= 0 dB. Null when either side is unmeasured: an A/B that cannot be
 * levelled is not offered as if it were.
 */
export function matchedGains(source: Loudness | null, master: Loudness | null): { readonly sourceDb: number; readonly masterDb: number } | null {
  if (source === null || master === null || !Number.isFinite(source.lufs) || !Number.isFinite(master.lufs)) return null;
  const floor = Math.min(source.lufs, master.lufs);
  return { sourceDb: r2(Math.min(0, floor - source.lufs)), masterDb: r2(Math.min(0, floor - master.lufs)) };
}

/** A gain in dB as an HTMLMediaElement volume (0..1). */
