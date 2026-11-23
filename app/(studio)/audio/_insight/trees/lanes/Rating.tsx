"use client";

// THE LANE'S RIGHT COLUMN - the song's overall rating (its best track's mean) as the big figure,
// under it one bar per track in drawn order (the pick's bar emerald, an unscored track a flat
// hatched stub, never a zero), and the pick itself: play it, or open the lane on it.
import type { CSSProperties } from "react";

import { PlayMark } from "@gt/ui/components/audio/AudioPreview.tsx";
import { meanWord, SCORE_MAX } from "@gt/ui/components/audio/rubric.ts";
import { cx } from "@gt/ui/components/cx.ts";

import { flatten, meanOf } from "../place.ts";
import type { PlacedSong } from "../view.ts";
import { useHands } from "./ctx.ts";
import s from "./lanes.module.css";

export function Rating({ song }: { readonly song: PlacedSong }) {
  const h = useHands();
  const nodes = flatten(song.tree);
  const pick = nodes.find((n) => n.pick)?.track;
  return (
    <div className={s.rating}>
      <b className={cx(s.big, song.rating === null && s.unscored)} aria-label={`rating ${meanWord(song.rating)}`}>
        {meanWord(song.rating)}
      </b>
      <span className={s.bars} aria-hidden="true">
        {nodes.map((n) => {
          const m = meanOf(n.track);
          return <i key={n.track.key} className={cx(s.bar, n.pick && s.barPick, m === null && s.barNone)} style={{ "--m": m === null ? 0 : m / SCORE_MAX } as CSSProperties} />;
        })}
      </span>
      {pick !== undefined && (
        <span className={s.pickLine}>
          {pick.src !== null && (
            <button type="button" className={cx(s.play, h.playing === pick.key && s.playOn)} aria-label={`${h.playing === pick.key ? "pause" : "play"} the pick of ${song.song.title}`} onClick={() => h.play(pick)}>
              <PlayMark on={h.playing === pick.key} className={s.playMark} />
            </button>
          )}
          <button type="button" className={s.pickName} aria-label={`open the pick of ${song.song.title}`} onClick={() => h.focus(song.song.id, pick.key)}>
            {pick.provider}
          </button>
        </span>
      )}
    </div>
  );
}
