"use client";

// ONE SONG, FOLDED - the outline's summary row: the song's title and genre, its size and how much
// of it is scored, the pick's provenance, a mini-bar per track (drawn best-first, the pick lit
// emerald, a partly scored one dim, an unscored one a hatched stub) and the overall rating in the
// fixed right column: "-" until a track of the song has all three dimensions scored.
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { cx } from "@gt/ui/components/cx.ts";
import { Glyph } from "@gt/ui/components/glyph/Glyph.tsx";
import { meanWord, PROVEN_MEAN } from "@gt/ui/components/audio/rubric.ts";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import { flatten } from "../place.ts";
import { ageWord, meansOf, type SongRow as SongRowModel } from "./rows.ts";
import type { DropBind } from "./useDrop.ts";
import s from "./outline.module.css";

export type SongRowProps = {
  readonly row: SongRowModel;
  readonly focused: boolean;
  readonly landed: boolean;
  readonly now: number;
  readonly onToggle: () => void;
  /** While a loose track is held: the row is a target (./useDrop.ts), lit when the track is over it. */
  readonly drop?: DropBind | undefined;
  readonly dropOn?: boolean;
};

function MiniBars({ row }: { readonly row: SongRowModel }) {
  const means = meansOf(row.song);
  const spoken = means.map((m) => meanWord(m.mean)).join(", ");
  return (
    <span className={s.bars} role="img" aria-label={`track means ${spoken}`}>
      {means.map((m) => (
        <span key={m.key} className={cx(s.bar, m.mean === null && s.barNone, m.partial && s.barPartial, m.pick && s.barPick)} style={m.mean === null ? undefined : { blockSize: `${(m.mean / 10) * 100}%` }} />
      ))}
    </span>
  );
}

/** A mean, or "-". `partial`: a mean over fewer than all dimensions, which rates nothing above it. */
export function Rating({ value, small = false, partial = false }: { readonly value: number | null; readonly small?: boolean; readonly partial?: boolean }) {
  return <b className={cx(s.rating, small && s.ratingSm, value === null && s.dash, partial && s.partial, !partial && value !== null && value >= PROVEN_MEAN && s.proven)}>{meanWord(value)}</b>;
}

export function SongRow({ row, focused, landed, now, onToggle, drop, dropOn = false }: SongRowProps) {
  const p = row.song;
  const pick = p.pick === null ? null : flatten(p.tree).find((n) => n.track.key === p.pick) ?? null;
  return (
    <div
      className={cx(s.row, s.songRow, focused && s.rowFocus, landed && s.landed, dropOn && s.dropRow)}
      role="row"
      aria-level={1}
      aria-expanded={row.open}
      aria-label={`${p.song.title}, rating ${meanWord(p.rating)}, ${p.count} tracks`}
      tabIndex={focused ? 0 : -1}
      data-row={row.id}
      {...drop}
    >
      <span className={s.name} role="gridcell">
        <button type="button" tabIndex={-1} className={s.fold} aria-label={`${row.open ? "fold" : "open"} ${p.song.title}`} onClick={onToggle}>
          <Glyph name={row.open ? "down" : "chevR"} className={s.foldGlyph} />
        </button>
        <span className={s.songTitle}>{p.song.title}</span>
        {p.song.genre !== null && <Chip label={p.song.genre} casing="lower" ghost />}
        {pick !== null && (
          <span className={s.pickLine}>
            <span className={s.pickMark} aria-hidden="true" />
            {pick.how} · {pick.track.provider} · {ageWord(pick.track.createdAt, now)}
          </span>
        )}
      </span>
      <span className={s.facts} role="gridcell">
        <Tally value={p.count} label={p.count === 1 ? "track" : "tracks"} />
      </span>
      <span className={s.wide} role="gridcell">
        <MiniBars row={row} />
      </span>
      <span className={s.facts} role="gridcell">
        <Tally value={p.scored} of={p.count} label="scored" />
      </span>
      <span className={s.rateCell} role="gridcell">
        <Rating value={p.rating} />
      </span>
    </div>
  );
}
