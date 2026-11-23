"use client";

// DIRECTION B - THE SONG MAP (spark rubric-song-trees, prototype round). Songs are clusters on a
// pan/zoom world, shelved best-first (./map/layout.ts); the zoom is semantic (./map/camera.ts
// bands): far shows each song as a disc ringed by its rating, mid every track as a pill on its
// tree with the how on each edge, near the RubricCards themselves. The rating column docked at the
// left is the overall rating per song and the keyboard path (the drawn set is not the tab order);
// the inspector at the right scores and places the selected track at any band.
import { useMemo, useState, type KeyboardEvent } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { useTransport } from "../../_audio/useTransport.ts";
import { Column, UNSORTED } from "./map/Column.tsx";
import { Inspector } from "./map/Inspector.tsx";
import { layout as lay, NODE_H, NODE_W } from "./map/layout.ts";
import { useCamera } from "./map/useCamera.ts";
import { useMoved } from "./map/useMoved.ts";
import { World } from "./map/World.tsx";
import s from "./map/map.module.css";
import type { TreesState } from "./useTrees.ts";
import type { TrackHow, TrackKey, TreeTrack } from "./view.ts";

export type TreesProps = {
  readonly trees: TreesState;
  readonly trackOf: (key: TrackKey) => TreeTrack | undefined;
};

const ZOOM_STEP = 1.4;
const NUDGE = 120;
const SONG_CAP = 0.95;

export function TreesMap({ trees }: TreesProps) {
  const { placed } = trees;
  const map = useMemo(() => lay(placed), [placed]);
  const { viewport, world, band, view, fly, zoom, fit, follow, nudge } =
    useCamera(map.world);
  const [selected, setSelected] = useState<TrackKey | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const transport = useTransport((w) => setRefusal(w));
  const moved = useMoved(map, selected, follow);

  const songOf = (key: TrackKey): string | null =>
    map.nodes.get(key)?.song ??
    (map.loose.some((l) => l.key === key) ? UNSORTED : null);
  const flyNode = (key: TrackKey): void => {
    const n = map.nodes.get(key) ?? map.loose.find((l) => l.key === key);
    if (n !== undefined)
      fly(
        { x: n.x - NODE_W / 2, y: n.y - NODE_H / 2, w: NODE_W * 2, h: NODE_H * 2 },
        1,
      );
  };
  const onSong = (id: string): void => {
    setOpen((o) => (o === id ? null : id));
    const c = map.clusters.find((x) => x.id === id);
    fly(c ?? map.unsorted, SONG_CAP);
  };
  const select = (key: TrackKey): void => {
    setSelected(key);
    setOpen(songOf(key));
  };
  const play = (key: TrackKey): void => {
    const t =
      map.nodes.get(key)?.node.track ??
      map.loose.find((l) => l.key === key)?.loose.track;
    if (t?.src != null) transport.toggle(key, t.src);
  };
  const match = (
    song: string,
    parent: TrackKey,
    how: Exclude<TrackHow, "root">,
  ): void => {
    if (selected === null) return;
    trees.match(selected, song, parent, how);
    setOpen(song);
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget) return;
    const act: Record<string, () => void> = {
      "+": () => zoom(ZOOM_STEP),
      "=": () => zoom(ZOOM_STEP),
      "-": () => zoom(1 / ZOOM_STEP),
      "0": fit,
      ArrowLeft: () => nudge(NUDGE, 0),
      ArrowRight: () => nudge(-NUDGE, 0),
      ArrowUp: () => nudge(0, NUDGE),
      ArrowDown: () => nudge(0, -NUDGE),
    };
    const f = act[e.key];
    if (f === undefined) return;
    e.preventDefault();
    f();
  };

  return (
    <div className={s.map}>
      <Column
        placed={placed}
        open={open}
        selected={selected}
        onSong={onSong}
        onTrack={(k) => {
          select(k);
          flyNode(k);
        }}
      />
      <div
        ref={viewport}
        className={s.stage}
        tabIndex={0}
        role="region"
        aria-label="song map"
        aria-roledescription="map"
        onKeyDown={keys}
      >
        <div className={s.tools}>
          <Button
            label="zoom out"
            size="sm"
            onPress={() => zoom(1 / ZOOM_STEP)}
          />
          <Button label="zoom in" size="sm" onPress={() => zoom(ZOOM_STEP)} />
          <Button label="fit" size="sm" onPress={fit} />
        </div>
        {refusal !== null && (
          <div className={s.bandTag}>
            <ErrorLine message={refusal} live />
          </div>
        )}
        <div ref={world} className={s.world}>
          <World
            layout={map}
            band={band}
            view={view}
            selected={selected}
            song={open}
            moved={moved}
            playing={transport.playing}
            onSelect={select}
            onSong={onSong}
            onPlay={play}
            onScore={trees.score}
          />
        </div>
      </div>
      <Inspector
        placed={placed}
        layout={map}
        selected={selected}
        playing={selected !== null && transport.playing === selected}
        onPlay={() => selected !== null && play(selected)}
        onScore={(dim, v) => selected !== null && trees.score(selected, dim, v)}
        onMatch={match}
        onNewTree={() => {
          if (selected === null) return;
          trees.newTree(selected);
          setOpen(`song-new-${selected}`);
        }}
        onUnmatch={() => {
          if (selected === null) return;
          trees.unmatch(selected);
          setOpen(UNSORTED);
        }}
      />
    </div>
  );
}
