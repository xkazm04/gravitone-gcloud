"use client";

// THE WORLD LAYER - everything that lives in world units, under the one transform the camera
// writes. What it draws is a function of the band: far draws only the songs' discs and the
// unsorted region's head; mid adds every track as a pill and every edge; near swaps the pills in
// view (the rested rectangle, overscanned) for RubricCards. Culling only ever applies to cards.

import type { TrackKey } from "../view.ts";
import { meets, type Band, type Rect } from "./camera.ts";
import { Cluster } from "./Cluster.tsx";
import { Edges } from "./Edges.tsx";
import { NODE_H, NODE_W, type MapLayout } from "./layout.ts";
import { NodeView } from "./NodeView.tsx";
import s from "./map.module.css";

export type WorldProps = {
  readonly layout: MapLayout;
  readonly band: Band;
  readonly view: Rect | null;
  readonly selected: TrackKey | null;
  readonly song: string | null;
  readonly moved: ReadonlySet<TrackKey>;
  readonly playing: string | null;
  readonly onSelect: (key: TrackKey) => void;
  readonly onSong: (id: string) => void;
  readonly onPlay: (key: TrackKey) => void;
  readonly onScore: (key: TrackKey, dim: string, value: number | null) => void;
};

export function World(p: WorldProps) {
  const { layout, band } = p;
  const u = layout.unsorted;
  const card = (x: number, y: number): boolean => band === "near" && p.view !== null && meets(p.view, { x, y, w: NODE_W, h: NODE_H });
  const node = (key: TrackKey) => ({
    card: false,
    on: p.selected === key,
    moved: p.moved.has(key),
    playing: p.playing === key,
    onSelect: () => p.onSelect(key),
    onPlay: () => p.onPlay(key),
    onScore: (dim: string, v: number | null) => p.onScore(key, dim, v),
  });
  return (
    <>
      {layout.clusters.map((c) => (
        <Cluster key={c.id} c={c} band={band} on={p.song === c.id} onOpen={() => p.onSong(c.id)} />
      ))}
      <div className={s.unsorted} style={{ width: u.w, height: u.h, transform: `translate(${u.x}px, ${u.y}px)` }}>
        {band === "far" ? (
          <div className={s.farHead} style={{ fontSize: u.w * 0.045 }}>
            <span>unsorted</span>
            <b>{layout.loose.length}</b>
          </div>
        ) : (
          <div className={s.clusterHead}>
            <span>unsorted</span>
            <small>{layout.loose.length} loose</small>
          </div>
        )}
      </div>
      <Edges layout={layout} selected={p.selected} song={p.song} far={band === "far"} />
      {band === "far" &&
        layout.loose.map((l) => <div key={l.key} className={s.ghostNode} style={{ width: NODE_W, height: NODE_H, transform: `translate(${l.x}px, ${l.y}px)` }} />)}
      {band !== "far" && (
        <>
          {[...layout.nodes.values()].map((n) => (
            <NodeView key={n.key} {...node(n.key)} card={card(n.x, n.y)} track={n.node.track} x={n.x} y={n.y} how={n.node.how} pick={n.node.pick} />
          ))}
          {layout.loose.map((l) => (
            <NodeView key={l.key} {...node(l.key)} card={card(l.x, l.y)} track={l.loose.track} x={l.x} y={l.y} how="loose" pick={false} suggestions={l.loose.suggestions.length} />
          ))}
        </>
      )}
    </>
  );
}
