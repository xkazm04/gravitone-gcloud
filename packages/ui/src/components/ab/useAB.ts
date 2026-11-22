"use client";

// A BEFORE/AFTER YOU JUDGE BY EAR (spark audio-compose-unify S2, the master stage; prototype WP6p look C, the owner's
// pick 2026-11-22). Two versions of one piece play as two layers of ONE transport (../audio/useMix.ts): both decoded,
// both started on the same AudioContext time, so a switch moves a gain (useMix ramps it over 15 ms) and never the
// position - gapless, and the two cannot drift. Each side plays at the gain its caller names: an A/B between versions
// is LOUDNESS-MATCHED (registry generated-music-acceptance: the louder reads as the better), so the caller passes the
// trim that levels them, or 0 for as-delivered. Without an after side only the before plays.
//
// The keys are the keymap's `audio.master` mode (A before, B after, Space play/stop), bound while `keys` is on. A stop
// remembers where it was, so Space resumes from that second rather than the top.
//
// A side whose caller hands its `peaks` (read on the server: spark audio-compose-unify S3) draws from them and is not
// fetched until the first press - the waveform stops depending on the decode; playback still decodes. A side without
// them is decoded up front, so its waveform draws before the first press.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useKeys } from "../../keymap/dispatch.ts";
import { useMix, type MixLayer } from "../audio/useMix.ts";

export type Side = "before" | "after";
export type ABSource = { readonly href: string; readonly gainDb: number; readonly peaks?: readonly number[] | null };

/** The side carries a waveform of its own, so it needs no decode to be drawn. */
export const drawsItself = (x: ABSource | null): x is ABSource & { readonly peaks: readonly number[] } => x !== null && x.peaks !== undefined && x.peaks !== null && x.peaks.length > 0;

/** The hrefs to decode before the first press: the sides that cannot draw themselves. */
export const decodeFirst = (before: ABSource, after: ABSource | null): readonly string[] => [before, after].flatMap((x) => (x === null || drawsItself(x) ? [] : [x.href]));

export type AB = {
  readonly side: Side;
  readonly choose: (side: Side) => void;
  readonly playing: boolean;
  readonly loading: boolean;
  /** Play from where it stopped (or the top), or stop. */
  readonly toggle: () => void;
  /** Play from second `s` (a press on a strip is a press to listen from there). */
  readonly seek: (s: number) => void;
  readonly clock: number;
  /** The longest side once decoded, else the caller's measured length. */
  readonly duration: number | null;
  readonly failed: string | null;
  /** `n` peaks of a side's audio; null until decoded, or when the side has none. */
  readonly peaks: (side: Side, n: number) => readonly number[] | null;
  /** The after side exists. */
  readonly paired: boolean;
};

const KEY = "ab";

export function useAB(q: { readonly before: ABSource; readonly after: ABSource | null; readonly name: string; readonly durationS?: number | null; readonly keys?: boolean }): AB {
  const { play, stop, setMix, decode, peaks: peaksOf, position, state, clock, duration, failed } = useMix();
  const [side, setSide] = useState<Side>("before");
  const at = useRef(0);
  const { before, after, name } = q;
  const layers = useMemo((): readonly MixLayer[] => {
    const a: MixLayer = { id: "before", href: before.href, mix: { levelDb: before.gainDb } };
    return after === null ? [a] : [a, { id: "after", href: after.href, mix: { levelDb: after.gainDb } }];
  }, [before.href, before.gainDb, after]);

  // Only the chosen side is heard; the other plays on, muted, in lock-step.
  useEffect(() => {
    setMix("before", { muted: side !== "before" });
    setMix("after", { muted: side !== "after" });
  }, [side, setMix]);

  // A side without peaks is decoded up front, so its waveform draws before the first press; one with them waits for it.
  const hrefs = decodeFirst(before, after).join("\n");
  useEffect(() => {
    if (hrefs !== "") decode(hrefs.split("\n"));
  }, [hrefs, decode]);

  const paired = after !== null;
  const choose = useCallback((s: Side) => setSide(paired ? s : "before"), [paired]);
  const seek = useCallback((s: number) => play(KEY, layers, { from: s, name }), [play, layers, name]);
  const toggle = useCallback(() => {
    if (state !== "idle") {
      at.current = position();
      return stop();
    }
    // A stop by hand remembers its second; a piece that played to its end starts from the top.
    const from = at.current;
    at.current = 0;
    seek(from);
  }, [state, seek, position, stop]);

  useKeys("audio.master", { before: () => choose("before"), after: () => choose("after"), play: toggle }, { enabled: q.keys ?? true });

  const peaks = useCallback(
    (s: Side, n: number) => {
      const src = s === "before" ? before : after;
      if (src === null) return null;
      return drawsItself(src) ? src.peaks : peaksOf(src.href, n);
    },
    [peaksOf, before, after],
  );

  return { side, choose, playing: state === "playing", loading: state === "loading", toggle, seek, clock, duration: duration ?? q.durationS ?? null, failed, peaks, paired };
}
