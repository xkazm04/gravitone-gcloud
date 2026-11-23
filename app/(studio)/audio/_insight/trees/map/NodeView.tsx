"use client";

// ONE TRACK ON THE MAP, by band: at mid a pill carrying the real fields (how, provider, mean,
// scored n/3, verdict, date, length; the pick marked), at near the RubricCard itself so a score
// is given where the track sits. Positioned by a world transform that glides when a score
// re-places it; the pill stays out of the tab order (the rating column is the keyboard path).
import { RubricCard } from "@gt/ui/components/audio/Rubric.tsx";
import { meanWord } from "@gt/ui/components/audio/rubric.ts";

import { meanOf } from "../place.ts";
import type { TrackHow, TreeTrack } from "../view.ts";
import { NODE_H, NODE_W } from "./layout.ts";
import s from "./map.module.css";

export const dateOf = (iso: string): string => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const lengthOf = (sec: number | null): string | null => (sec === null ? null : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`);

export type NodeViewProps = {
  readonly track: TreeTrack;
  readonly x: number;
  readonly y: number;
  readonly how: TrackHow | "loose";
  readonly pick: boolean;
  /** Suggestions a loose track carries. */
  readonly suggestions?: number;
  readonly card: boolean;
  readonly on: boolean;
  readonly moved: boolean;
  readonly playing: boolean;
  readonly onSelect: () => void;
  readonly onPlay: () => void;
  readonly onScore: (dim: string, value: number | null) => void;
};

function Pill({ track, how, pick, suggestions, on, onSelect }: Pick<NodeViewProps, "track" | "how" | "pick" | "suggestions" | "on" | "onSelect">) {
  const mean = meanOf(track);
  const r = track.rubric;
  const len = lengthOf(track.durationS);
  return (
    <button
      type="button"
      tabIndex={-1}
      className={s.pill}
      data-on={on ? "1" : undefined}
      data-pick={pick ? "1" : undefined}
      data-rejected={track.verdict === "rejected" ? "1" : undefined}
      aria-label={`${track.title}, ${how}, mean ${meanWord(mean)}`}
      onClick={onSelect}
    >
      <span className={s.pTop}>
        <span className={s.pTitle}>{track.title}</span>
        <b className={s.pMean} data-none={mean === null ? "1" : undefined}>
          {meanWord(mean)}
        </b>
      </span>
      <span className={s.pMeta}>
        {pick && <span className={s.pick}>★ pick</span>}
        <span className={how === "loose" ? undefined : s[`h-${how === "root" ? "version" : how}`]}>{how === "root" ? "first" : how}</span>
        <span>{track.provider}</span>
        {suggestions !== undefined && suggestions > 0 && <span className={s["h-cover"]}>{suggestions} suggested</span>}
      </span>
      <span className={s.pMeta}>
        <span>
          {r.scored}/{r.of} scored
        </span>
        <span className={track.verdict === "rejected" ? s.rej : undefined}>{track.verdict}</span>
        <span>{dateOf(track.createdAt)}</span>
        {len !== null && <span>{len}</span>}
        {track.src === null && <span>no audio</span>}
      </span>
    </button>
  );
}

export function NodeView(p: NodeViewProps) {
  return (
    <div className={s.node} data-moved={p.moved ? "1" : undefined} data-node={p.track.key} style={{ width: NODE_W, height: p.card ? undefined : NODE_H, transform: `translate(${p.x}px, ${p.y}px)` }}>
      {p.card ? (
        <div className={s.card}>
          <RubricCard take={p.track} focused={p.on} dim={0} playing={p.playing} busy={[]} onFocus={p.onSelect} onPlay={p.onPlay} onScore={p.onScore} />
        </div>
      ) : (
        <Pill track={p.track} how={p.how} pick={p.pick} on={p.on} onSelect={p.onSelect} {...(p.suggestions === undefined ? {} : { suggestions: p.suggestions })} />
      )}
    </div>
  );
}
