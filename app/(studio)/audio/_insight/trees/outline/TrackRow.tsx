"use client";

// ONE TRACK, UNFOLDED - indented under its song with tree guides (a rail per ancestor that has a
// later sibling, a tee or an elbow into this row), the HOW it came from its parent, the three
// dimensions as compact meters scored in place, provider, age and length, and its mean in the
// rating column. The track's own acts are chips: the full RubricCard, and back to the loose pile.
import { PlayMark } from "@gt/ui/components/audio/AudioPreview.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import type { Tone } from "@gt/ui/components/chip/tone.ts";
import { cx } from "@gt/ui/components/cx.ts";

import { meanOf } from "../place.ts";
import type { TrackHow } from "../view.ts";
import { ageWord, durWord, type TrackRow as TrackRowModel } from "./rows.ts";
import { Rating } from "./SongRow.tsx";
import { StepMeter } from "./StepMeter.tsx";
import s from "./outline.module.css";

export const HOW_TONE: Readonly<Record<TrackHow, Tone>> = { root: "neutral", version: "neutral", master: "cyan", cover: "amber", remake: "violet" };

export type TrackRowProps = {
  readonly row: TrackRowModel;
  readonly focused: boolean;
  /** The dimension the number row scores while this row is focused. */
  readonly dim: number;
  readonly cardOpen: boolean;
  readonly playing: boolean;
  readonly landed: boolean;
  readonly now: number;
  readonly onPlay: () => void;
  readonly onScore: (dim: string, value: number | null) => void;
  readonly onCard: () => void;
  readonly onLoose: () => void;
};

function Guides({ row }: { readonly row: TrackRowModel }) {
  if (row.node.depth === 0) return null;
  return (
    <span className={s.guides} aria-hidden="true">
      {row.rails.map((on, i) => (
        <span key={i} className={cx(s.guide, on && s.rail)} />
      ))}
      <span className={cx(s.guide, row.last ? s.elbow : s.tee)} />
    </span>
  );
}

export function TrackRow({ row, focused, dim, cardOpen, playing, landed, now, onPlay, onScore, onCard, onLoose }: TrackRowProps) {
  const { node, song } = row;
  const t = node.track;
  const name = t.title === song.song.title ? (t.ref.id) : t.title;
  return (
    <div
      className={cx(s.row, s.trackRow, focused && s.rowFocus, node.pick && s.pickRow, landed && s.landed)}
      role="row"
      aria-level={node.depth + 2}
      aria-label={`${node.how} ${t.title} ${t.provider}${node.pick ? ", pick" : ""}`}
      tabIndex={focused ? 0 : -1}
      data-row={row.id}
    >
      <span className={s.name} role="gridcell">
        <Guides row={row} />
        {t.src !== null ? (
          <button type="button" tabIndex={-1} className={cx(s.play, playing && s.playOn)} aria-label={`${playing ? "pause" : "play"} ${t.title}`} onClick={onPlay}>
            <PlayMark on={playing} className={s.playMark} />
          </button>
        ) : (
          <span className={s.play} aria-hidden="true" data-silent="true" />
        )}
        <Chip label={node.how} casing="lower" tone={HOW_TONE[node.how]} ghost={node.how === "root"} />
        <span className={cx(s.trackName, t.verdict === "rejected" && s.rejected)}>{name}</span>
        {node.pick && <Chip label="pick" casing="lower" tone="emerald" dot />}
        {node.by === "manual" && <Chip label="placed" casing="lower" ghost />}
        {t.verdict === "rejected" && <Chip label="rejected" casing="lower" tone="rose" />}
      </span>
      <span className={s.meta} role="gridcell">
        {t.provider} · {ageWord(t.createdAt, now)} · {durWord(t.durationS)}
      </span>
      <span className={cx(s.wide, s.meters)} role="gridcell">
        {t.rubric.dims.map((d, i) => (
          <StepMeter key={d.dim} d={d} title={t.title} active={focused && i === dim} onScore={onScore} />
        ))}
      </span>
      <span className={s.acts} role="gridcell">
        <Chip label="card" casing="lower" onPress={onCard} pressed={cardOpen} />
        {node.depth > 0 && <Chip label="loose" casing="lower" onPress={onLoose} />}
      </span>
      <span className={s.rateCell} role="gridcell">
        <Rating value={meanOf(t)} small />
      </span>
    </div>
  );
}
