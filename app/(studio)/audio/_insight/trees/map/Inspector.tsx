"use client";

// THE SELECTED TRACK, DOCKED - its RubricCard (scored here at any band), where it sits (song,
// how, parent) and its placement. Nothing selected: an Empty with no act.
import { RubricCard } from "@gt/ui/components/audio/Rubric.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";

import type { Placed, TrackHow, TrackKey } from "../view.ts";
import type { MapLayout } from "./layout.ts";
import { dateOf, lengthOf } from "./NodeView.tsx";
import { Placement } from "./Placement.tsx";
import s from "./map.module.css";

type Props = {
  readonly placed: Placed;
  readonly layout: MapLayout;
  readonly selected: TrackKey | null;
  readonly playing: boolean;
  readonly onPlay: () => void;
  readonly onScore: (dim: string, value: number | null) => void;
  readonly onMatch: (song: string, parent: TrackKey, how: Exclude<TrackHow, "root">) => void;
  readonly onNewTree: () => void;
  readonly onUnmatch: () => void;
};

export function Inspector(p: Props) {
  const n = p.selected === null ? undefined : p.layout.nodes.get(p.selected);
  const l = p.selected === null ? undefined : p.layout.loose.find((x) => x.key === p.selected);
  const track = n?.node.track ?? l?.loose.track;
  if (p.selected === null || track === undefined) {
    return (
      <aside className={s.inspector} aria-label="track">
        <Empty label="no track selected" compact />
      </aside>
    );
  }
  const titleOf = (k: TrackKey): string => p.layout.nodes.get(k)?.node.track.title ?? k;
  const song = n === undefined ? undefined : p.placed.songs.find((x) => x.song.id === n.song);
  const parent = song?.song.edges.find((e) => e.child === n?.key);
  const len = lengthOf(track.durationS);
  return (
    <aside className={s.inspector} aria-label="track">
      <RubricCard take={track} focused dim={0} playing={p.playing} busy={[]} onFocus={() => undefined} onPlay={p.onPlay} onScore={p.onScore} />
      <div className={s.where}>
        {song === undefined ? <Chip label="unsorted" casing="lower" ghost /> : <Chip label={song.song.title} casing="lower" tone="cyan" />}
        {n !== undefined && <Chip label={n.node.how === "root" ? "first" : n.node.how} casing="lower" />}
        {parent !== undefined && <span>of {titleOf(parent.parent)}</span>}
        {n?.node.pick === true && <Chip label="pick" casing="lower" tone="emerald" dot />}
        <span>{dateOf(track.createdAt)}</span>
        {len !== null && <span>{len}</span>}
      </div>
      <Placement
        placed={p.placed}
        trackKey={p.selected}
        song={n?.song ?? null}
        suggestions={l?.loose.suggestions ?? []}
        titleOf={titleOf}
        onMatch={p.onMatch}
        onNewTree={p.onNewTree}
        onUnmatch={p.onUnmatch}
      />
    </aside>
  );
}
