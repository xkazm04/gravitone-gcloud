"use client";

// THE RATING COLUMN - every song in rating order, its overall rating (best track's mean), its
// size and how much of it is scored. It is the map's keyboard path: a song opens to its tracks
// in drawn order (depth by indent, the how beside each), the unsorted pile to its loose tracks,
// and pressing either flies the camera there. Every one of the tracks is reachable from here.
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { meanWord } from "@gt/ui/components/audio/rubric.ts";

import { flatten, meanOf } from "../place.ts";
import type { Placed, TrackKey, TreeTrack } from "../view.ts";
import s from "./map.module.css";

export const UNSORTED = "unsorted";
const PROVEN = 7;

type Props = {
  readonly placed: Placed;
  /** The open song's id, or UNSORTED. */
  readonly open: string | null;
  readonly selected: TrackKey | null;
  readonly onSong: (id: string) => void;
  readonly onTrack: (key: TrackKey) => void;
};

function Track({ t, depth, how, on, onPress }: { readonly t: TreeTrack; readonly depth: number; readonly how: string; readonly on: boolean; readonly onPress: () => void }) {
  return (
    <li>
      <button type="button" className={s.trk} aria-current={on || undefined} style={{ paddingLeft: `calc(var(--sp-2) + var(--sp-3) * ${depth})` }} onClick={onPress}>
        <span className={`${s.trkHow} ${how === "first" || how === "loose" ? "" : s[`h-${how}`]}`}>{how}</span>
        <span className={s.name}>{t.title}</span>
        <span className={s.count}>{t.provider}</span>
        <b className={s.count}>{meanWord(meanOf(t))}</b>
      </button>
    </li>
  );
}

export function Column({ placed, open, selected, onSong, onTrack }: Props) {
  return (
    <nav className={s.column} aria-label="songs by rating">
      <div className={s.columnHead}>
        <CapsHeading text="songs" tally={{ value: placed.songs.length, label: `· ${placed.total} tracks` }} />
      </div>
      <ul className={s.songs}>
        {placed.songs.map((p, i) => (
          <li key={p.song.id}>
            <button type="button" className={s.song} aria-current={open === p.song.id || undefined} aria-expanded={open === p.song.id} onClick={() => onSong(p.song.id)}>
              <span className={s.rank}>{i + 1}</span>
              <span className={s.name}>{p.song.title}</span>
              <span className={s.count}>
                {p.scored}/{p.count}
              </span>
              <b className={s.rate} data-proven={p.rating !== null && p.rating >= PROVEN ? "1" : undefined} data-none={p.rating === null ? "1" : undefined}>
                {meanWord(p.rating)}
              </b>
            </button>
            {open === p.song.id && (
              <ul className={s.tracks}>
                {flatten(p.tree).map((n) => (
                  <Track key={n.track.key} t={n.track} depth={n.depth} how={n.how === "root" ? "first" : n.how} on={selected === n.track.key} onPress={() => onTrack(n.track.key)} />
                ))}
              </ul>
            )}
          </li>
        ))}
        <li>
          <button type="button" className={s.song} aria-current={open === UNSORTED || undefined} aria-expanded={open === UNSORTED} onClick={() => onSong(UNSORTED)}>
            <span className={s.rank}>·</span>
            <span className={s.name}>unsorted</span>
            <span className={s.count}>{placed.loose.filter((l) => l.suggestions.length > 0).length} suggested</span>
            <b className={s.rate}>{placed.loose.length}</b>
          </button>
          {open === UNSORTED && (
            <ul className={s.tracks}>
              {placed.loose.map((l) => (
                <Track key={l.key} t={l.track} depth={0} how="loose" on={selected === l.key} onPress={() => onTrack(l.key)} />
              ))}
            </ul>
          )}
        </li>
      </ul>
    </nav>
  );
}
