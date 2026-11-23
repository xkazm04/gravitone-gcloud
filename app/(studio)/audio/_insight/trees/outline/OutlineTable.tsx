"use client";

// THE TREE-TABLE - one row per song (folded by default), its tracks under it when unfolded, the
// focused track's RubricCard opened beneath its row. One roving tab stop: the focused row; the
// arrows and the number row act through ./keys.ts. A placement change settles (./useSettle.ts).
import { Fragment, useEffect, useRef, type KeyboardEvent } from "react";

import { RubricCard } from "@gt/ui/components/audio/Rubric.tsx";
import { RUBRIC } from "@gt/ui/components/audio/rubric.ts";

import type { Placed, TrackKey } from "../view.ts";
import { keyAct } from "./keys.ts";
import type { Row } from "./rows.ts";
import { SongRow } from "./SongRow.tsx";
import { TrackRow } from "./TrackRow.tsx";
import { useSettle } from "./useSettle.ts";
import s from "./outline.module.css";

const DIMS = RUBRIC.music.length;

export type OutlineTableProps = {
  readonly rows: readonly Row[];
  readonly placed: Placed;
  readonly focused: string | null;
  readonly dim: number;
  readonly card: TrackKey | null;
  readonly landed: string | null;
  readonly playing: string | null;
  readonly now: number;
  readonly onFocus: (id: string) => void;
  readonly onDim: (dim: number) => void;
  readonly onFold: (song: string, open: boolean) => void;
  readonly onCard: (key: TrackKey | null) => void;
  readonly onPlay: (key: TrackKey, src: string) => void;
  readonly onScore: (key: TrackKey, dim: string, value: number | null) => void;
  readonly onLoose: (key: TrackKey) => void;
};

export function OutlineTable(p: OutlineTableProps) {
  const box = useRef<HTMLDivElement | null>(null);
  useSettle(box, p.placed);
  const at = Math.max(0, p.rows.findIndex((r) => r.id === p.focused));
  const stop = p.rows[at]?.id ?? null;

  // The focused row follows the keys: DOM focus moves with it while the hand is in the table.
  useEffect(() => {
    const root = box.current;
    if (root === null || stop === null || !root.contains(document.activeElement)) return;
    const el = root.querySelector<HTMLElement>(`[data-row="${CSS.escape(stop)}"]`);
    if (el !== null && document.activeElement !== el && !el.contains(document.activeElement)) el.focus();
  }, [stop]);

  // A track that just landed (accepted, placed, a new tree) is brought into view.
  useEffect(() => {
    if (p.landed === null) return;
    box.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(p.landed)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [p.landed]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as HTMLElement).closest("input, select, textarea") !== null) return;
    const act = keyAct(e.key, p.rows, at, p.dim, DIMS);
    if (act === null) return;
    e.preventDefault();
    const row = p.rows[at];
    const track = row?.kind === "track" ? row.node.track : null;
    if (act.kind === "focus") p.onFocus(act.id);
    else if (act.kind === "fold") p.onFold(act.song, act.open);
    else if (act.kind === "dim") p.onDim(act.dim);
    else if (track === null) return;
    else if (act.kind === "card") p.onCard(p.card === track.key ? null : track.key);
    else if (act.kind === "play") {
      if (track.src !== null) p.onPlay(track.key, track.src);
    } else {
      const d = track.rubric.dims[p.dim];
      if (d !== undefined) p.onScore(track.key, d.dim, d.value === act.value ? null : act.value);
    }
  };

  return (
    <div
      ref={box}
      className={s.table}
      role="treegrid"
      aria-label="songs"
      aria-rowcount={p.rows.length}
      onKeyDown={onKey}
      onFocus={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset["row"];
        if (id !== undefined && id !== p.focused) p.onFocus(id);
      }}
    >
      {p.rows.map((r) =>
        r.kind === "song" ? (
          <SongRow key={r.id} row={r} focused={r.id === stop} landed={r.id === p.landed} now={p.now} onToggle={() => p.onFold(r.song.song.id, !r.open)} />
        ) : (
          <Fragment key={r.id}>
            <TrackRow
              row={r}
              focused={r.id === stop}
              dim={p.dim}
              cardOpen={p.card === r.node.track.key}
              playing={p.playing === r.node.track.key}
              landed={r.id === p.landed}
              now={p.now}
              onPlay={() => r.node.track.src !== null && p.onPlay(r.node.track.key, r.node.track.src)}
              onScore={(dim, v) => p.onScore(r.node.track.key, dim, v)}
              onCard={() => p.onCard(p.card === r.node.track.key ? null : r.node.track.key)}
              onLoose={() => p.onLoose(r.node.track.key)}
            />
            {p.card === r.node.track.key && (
              <div className={s.card} role="row" aria-level={r.node.depth + 3}>
                <div role="gridcell">
                  <RubricCard
                    take={r.node.track}
                    focused={r.id === stop}
                    dim={p.dim}
                    playing={p.playing === r.node.track.key}
                    busy={[]}
                    onFocus={() => p.onFocus(r.id)}
                    onPlay={() => r.node.track.src !== null && p.onPlay(r.node.track.key, r.node.track.src)}
                    onScore={(dim, v) => p.onScore(r.node.track.key, dim, v)}
                  />
                </div>
              </div>
            )}
          </Fragment>
        ),
      )}
    </div>
  );
}
