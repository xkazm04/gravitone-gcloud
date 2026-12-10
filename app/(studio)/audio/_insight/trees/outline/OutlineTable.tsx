"use client";

// THE TREE-TABLE - one row per song (folded by default), its tracks under it when unfolded, the
// focused track's RubricCard opened beneath its row. One roving tab stop: the focused row. The keys
// are the keymap's (mode audio.rubric, ./useOutlineKeys.ts); the table only follows focus. A
// placement change settles (./useSettle.ts). A track row carries the track menu (right press, or the
// ContextMenu key / Shift+F10 on the focused row), RubricDesk's seam.
import { Fragment, useEffect, useRef } from "react";

import { cx } from "@gt/ui/components/cx.ts";

import { RubricCard } from "@gt/ui/components/audio/Rubric.tsx";
import type { TrackMenuBind } from "@gt/ui/components/track-menu/useTrackMenu.tsx";

import { flatten } from "../place.ts";
import type { Placed, PlacedNode, TrackKey } from "../view.ts";
import type { Row } from "./rows.ts";
import { SongRow } from "./SongRow.tsx";
import { TrackRow } from "./TrackRow.tsx";
import { dragOf, DROP_HOWS, type useDrop } from "./useDrop.ts";
import { useSettle } from "./useSettle.ts";
import s from "./outline.module.css";

export type OutlineTableProps = {
  readonly rows: readonly Row[];
  readonly placed: Placed;
  readonly focused: string | null;
  readonly dim: number;
  readonly card: TrackKey | null;
  readonly landed: string | null;
  readonly playing: string | null;
  readonly loading?: string | null;
  readonly busy: ReadonlyMap<TrackKey, readonly string[]>;
  readonly now: number;
  readonly onFocus: (id: string) => void;
  readonly onFold: (song: string, open: boolean) => void;
  readonly onCard: (key: TrackKey | null) => void;
  readonly onPlay: (key: TrackKey, src: string) => void;
  readonly onScore: (key: TrackKey, dim: string, value: number | null) => void;
  readonly onLoose: (key: TrackKey) => void;
  readonly menuOf: (node: PlacedNode) => TrackMenuBind;
  /** A loose track held over the outline (./useDrop.ts): the rows become targets and the new-tree bar shows. */
  readonly held: TrackKey | null;
  readonly drop: ReturnType<typeof useDrop>;
  /** A placed track picked up by its name (or put down: null). */
  readonly onHold: (key: TrackKey | null) => void;
};

/** The held track and its branch: none of them is a target for it. */
function blockedBy(placed: Placed, held: TrackKey | null): ReadonlySet<TrackKey> {
  if (held === null) return new Set();
  for (const p of placed.songs) {
    const node = flatten(p.tree).find((n) => n.track.key === held);
    if (node !== undefined) return new Set(flatten(node).map((n) => n.track.key));
  }
  return new Set([held]);
}

export function OutlineTable(p: OutlineTableProps) {
  const box = useRef<HTMLDivElement | null>(null);
  useSettle(box, p.placed);
  const at = Math.max(0, p.rows.findIndex((r) => r.id === p.focused));
  const stop = p.rows[at]?.id ?? null;
  const blocked = blockedBy(p.placed, p.held);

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

  return (
    <div
      ref={box}
      className={s.table}
      role="treegrid"
      aria-label="songs"
      aria-rowcount={p.rows.length}
      onFocus={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset["row"];
        if (id !== undefined && id !== p.focused) p.onFocus(id);
      }}
    >
      {p.held !== null && (
        <div className={cx(s.dropNew, p.drop.over?.id === "new" && s.dropOn)} {...p.drop.bind("new", { kind: "new" })}>
          new tree
        </div>
      )}
      {p.rows.map((r) => {
        if (r.kind === "song") {
          const target = { kind: "under", song: r.song.song.id, parent: r.song.tree.track.key } as const;
          const open = p.held !== null && !blocked.has(target.parent);
          return <SongRow key={r.id} row={r} focused={r.id === stop} landed={r.id === p.landed} now={p.now} onToggle={() => p.onFold(r.song.song.id, !r.open)} drop={open ? p.drop.bind(r.id, target) : undefined} dropOn={open && p.drop.over?.id === r.id} />;
        }
        const t = r.node.track;
        const under = { kind: "under", song: r.node.song, parent: t.key } as const;
        const open = p.held !== null && !blocked.has(t.key);
        const play = (): void => {
          if (t.src !== null) p.onPlay(t.key, t.src);
        };
        return (
          <Fragment key={r.id}>
            <TrackRow
              row={r}
              focused={r.id === stop}
              dim={p.dim}
              cardOpen={p.card === t.key}
              playing={p.playing === t.key}
              loading={p.loading === t.key}
              landed={r.id === p.landed}
              busy={p.busy.get(t.key) ?? []}
              now={p.now}
              menu={p.menuOf(r.node)}
              onPlay={play}
              onScore={(dim, v) => p.onScore(t.key, dim, v)}
              onCard={() => p.onCard(p.card === t.key ? null : t.key)}
              onLoose={() => p.onLoose(t.key)}
              drag={r.node.depth > 0 ? dragOf(t.key, p.onHold) : undefined}
              held={p.held === t.key}
              drop={open ? p.drop.bind(r.id, under) : undefined}
              dropZones={
                open && p.drop.over?.id === r.id ? (
                  <span className={s.dropHows}>
                    {DROP_HOWS.map((h) => (
                      <span key={h} className={cx(s.dropHow, p.drop.over?.how === h && s.dropOn)} {...p.drop.bind(r.id, under, h)}>
                        {h}
                      </span>
                    ))}
                  </span>
                ) : null
              }
              dropOn={open && p.drop.over?.id === r.id}
            />
            {p.card === t.key && (
              <div className={s.card} role="row" aria-level={r.node.depth + 3}>
                <div role="gridcell">
                  <RubricCard take={t} focused={r.id === stop} dim={p.dim} playing={p.playing === t.key} loading={p.loading === t.key} busy={p.busy.get(t.key) ?? []} onFocus={() => p.onFocus(r.id)} onPlay={play} onScore={(dim, v) => p.onScore(t.key, dim, v)} />
                </div>
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
