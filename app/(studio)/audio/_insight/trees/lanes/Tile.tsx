"use client";

// ONE TRACK, FOLDED - the small tile a lane draws at the spine and tree levels: its mean, three
// pips for the dimensions scored, the provider's letter, and the marks that matter at a glance
// (the song's pick, proven, rejected, playing). Pressed, it opens its lane on this track's card;
// while a track is armed for placing it is a target instead, and a drop lands under it.
import type { DragEvent } from "react";

import { meanWord } from "@gt/ui/components/audio/rubric.ts";
import { cx } from "@gt/ui/components/cx.ts";

import type { PlacedNode } from "../view.ts";
import { DRAG_TYPE, useHands } from "./ctx.ts";
import { providerMark } from "./read.ts";
import s from "./lanes.module.css";

export function spokenNode(n: PlacedNode): string {
  const r = n.track.rubric;
  return [
    n.track.title,
    n.how,
    n.track.provider,
    `mean ${meanWord(r.mean)}`,
    `${r.scored} of ${r.of} scored`,
    n.track.verdict,
    ...(n.pick ? ["pick"] : []),
    ...(r.proven ? ["proven"] : []),
  ].join(", ");
}

export function dragFrom(key: string) {
  return (e: DragEvent): void => {
    e.dataTransfer.setData(DRAG_TYPE, key);
    e.dataTransfer.effectAllowed = "move";
  };
}

export function useDropOn(song: string, parent: string) {
  const h = useHands();
  return {
    onDragOver: (e: DragEvent): void => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
    },
    onDrop: (e: DragEvent): void => {
      const key = e.dataTransfer.getData(DRAG_TYPE);
      if (key === "" || key === parent) return;
      e.preventDefault();
      e.stopPropagation();
      h.drop(song, parent, key);
    },
  };
}

export function Tile({ song, node }: { readonly song: string; readonly node: PlacedNode }) {
  const h = useHands();
  const t = node.track;
  const r = t.rubric;
  const target = h.armed !== null && h.armed !== t.key;
  const drop = useDropOn(song, t.key);
  return (
    <button
      type="button"
      data-flip={t.key}
      className={cx(s.tile, node.pick && s.pick, t.verdict === "rejected" && s.rejected, h.playing === t.key && s.playingTile, target && s.target, h.armed === t.key && s.armedTile)}
      aria-label={target ? `place under ${spokenNode(node)}` : spokenNode(node)}
      draggable={node.how !== "root"}
      onDragStart={dragFrom(t.key)}
      {...drop}
      onClick={() => (target ? h.drop(song, t.key) : h.focus(song, t.key))}
    >
      <b className={cx(s.mean, r.mean === null && s.unscored)}>{meanWord(r.mean)}</b>
      <span className={s.pips} aria-hidden="true">
        {r.dims.map((d) => (
          <i key={d.dim} className={cx(s.pipDot, d.value !== null && s.pipOn)} />
        ))}
      </span>
      <span className={s.prov} aria-hidden="true">
        {providerMark(t.provider)}
      </span>
      {r.proven && <i className={s.provenDot} aria-hidden="true" />}
    </button>
  );
}
