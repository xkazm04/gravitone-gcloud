"use client";

// ONE TRACK, UNFOLDED - indented under its song with tree guides (a rail per ancestor that has a
// later sibling, a tee or an elbow into this row), the HOW it came from its parent, the three
// dimensions as compact meters scored in place, provider, age and length, and its mean in the
// rating column - faint while the track is only partly scored, since only a fully scored track rates
// its song (../place.ts). The track's own acts are chips: the full RubricCard, and back to the loose
// pile; Edit, Delete, Remake and Master are its track menu (`menu`, spread on the row).
import type { ReactNode } from "react";

import { PlayMark, playWords } from "@gt/ui/components/audio/AudioPreview.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import type { Tone } from "@gt/ui/components/chip/tone.ts";
import { cx } from "@gt/ui/components/cx.ts";
import type { TrackMenuBind } from "@gt/ui/components/track-menu/useTrackMenu.tsx";

import { meanOf } from "../place.ts";
import type { TrackHow } from "../view.ts";
import { ageWord, durWord, type TrackRow as TrackRowModel } from "./rows.ts";
import { Rating } from "./SongRow.tsx";
import { StepMeter } from "./StepMeter.tsx";
import type { dragOf, DropBind } from "./useDrop.ts";
import s from "./outline.module.css";

export const HOW_TONE: Readonly<Record<TrackHow, Tone>> = { root: "neutral", version: "neutral", master: "cyan", cover: "amber", remake: "violet" };

export type TrackRowProps = {
  readonly row: TrackRowModel;
  readonly focused: boolean;
  /** The dimension the number row scores while this row is focused. */
  readonly dim: number;
  readonly cardOpen: boolean;
  readonly playing: boolean;
  readonly loading?: boolean;
  readonly landed: boolean;
  /** The dimensions whose score is still on its way to the store. */
  readonly busy: readonly string[];
  readonly now: number;
  readonly menu: TrackMenuBind;
  readonly onPlay: () => void;
  readonly onScore: (dim: string, value: number | null) => void;
  readonly onCard: () => void;
  readonly onLoose: () => void;
  /** While a loose track is held: the row is a target (./useDrop.ts); `dropZones` are its four hows, drawn over
   *  the meters while the track is over this row. */
  readonly drop?: DropBind | undefined;
  readonly dropZones?: ReactNode;
  readonly dropOn?: boolean;
  /** The name is the grip a placed track is dragged by (./useDrop.ts dragOf); a song's root has none. */
  readonly drag?: ReturnType<typeof dragOf> | undefined;
  /** This track is the one being dragged. */
  readonly held?: boolean;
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

export function TrackRow({ row, focused, dim, cardOpen, playing, loading = false, landed, busy, now, menu, onPlay, onScore, onCard, onLoose, drop, dropZones = null, dropOn = false, drag, held = false }: TrackRowProps) {
  const { node } = row;
  const t = node.track;
  // Always the title: a store id (a Suno clip id is a UUID) names nothing a person recognises; the how chip and
  // the date beside it tell same-titled members apart.
  const name = t.title;
  const partial = t.rubric.scored > 0 && t.rubric.scored < t.rubric.of;
  return (
    <div
      className={cx(s.row, s.trackRow, focused && s.rowFocus, node.pick && s.pickRow, landed && s.landed, dropOn && s.dropRow, held && s.heldRow)}
      role="row"
      aria-level={node.depth + 2}
      aria-label={`${node.how} ${t.title} ${t.provider}${node.pick ? ", pick" : ""}${partial ? `, ${t.rubric.scored} of ${t.rubric.of} scored` : ""}`}
      tabIndex={focused ? 0 : -1}
      data-row={row.id}
      {...menu}
      {...drop}
    >
      <span className={cx(s.name, drag !== undefined && s.grip)} role="gridcell" {...drag}>
        <Guides row={row} />
        {t.src !== null ? (
          <button type="button" tabIndex={-1} className={cx(s.play, playing && s.playOn)} aria-label={playWords(playing, loading, t.title)} aria-busy={loading || undefined} onClick={onPlay}>
            <PlayMark on={playing} loading={loading} className={s.playMark} />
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
        <span className={s.metaProvider}>{t.provider}</span>
        <span className={s.metaRest}>
          {ageWord(t.createdAt, now)} · {durWord(t.durationS)}
        </span>
      </span>
      <span className={cx(s.wide, s.meters)} role="gridcell">
        {dropZones}
        {t.rubric.dims.map((d, i) => (
          <StepMeter key={d.dim} d={d} title={t.title} active={focused && i === dim} busy={busy.includes(d.dim)} onScore={onScore} />
        ))}
      </span>
      <span className={s.acts} role="gridcell">
        <Chip label="card" casing="lower" onPress={onCard} pressed={cardOpen} />
        {node.depth > 0 && <Chip label="loose" casing="lower" onPress={onLoose} />}
      </span>
      <span className={s.rateCell} role="gridcell">
        <Rating value={meanOf(t)} small partial={partial} />
      </span>
    </div>
  );
}
