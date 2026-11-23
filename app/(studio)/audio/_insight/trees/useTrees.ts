"use client";

// SONG TREES, THE PROTOTYPE'S STATE - one hook every direction uses, so the three differ only in
// how they draw. Scores, matches and new trees live here, in memory (the round is fixture-only);
// every change re-places through ./place.ts, so a score that lifts a branch moves it at once.
import { useMemo, useState } from "react";

import type { Ratings } from "@gt/ui/components/audio/rubric.ts";

import { place } from "./place.ts";
import type { Placed, SongTree, SongTreeView, TrackHow, TrackKey } from "./view.ts";

export type TreesState = {
  readonly placed: Placed;
  /** Score one dimension of a track; null clears it. */
  readonly score: (key: TrackKey, dim: string, value: number | null) => void;
  /** Put a loose track (or move a placed one) under `parent` in `song`, by `how`. */
  readonly match: (key: TrackKey, song: string, parent: TrackKey, how: Exclude<TrackHow, "root">) => void;
  /** Start a new song with this track as its root. */
  readonly newTree: (key: TrackKey, title?: string) => void;
  /** Send a placed, non-root track back to the loose pile. */
  readonly unmatch: (key: TrackKey) => void;
};

type Edits = { readonly songs: readonly SongTree[]; readonly loose: SongTreeView["loose"] };

export function useTrees(view: SongTreeView): TreesState {
  const [over, setOver] = useState<ReadonlyMap<TrackKey, Ratings>>(new Map());
  const [edits, setEdits] = useState<Edits>({ songs: view.songs, loose: view.loose });
  const placed = useMemo(() => place({ tracks: view.tracks, ...edits }, over), [view.tracks, edits, over]);

  const score = (key: TrackKey, dim: string, value: number | null): void => setOver((m) => new Map(m).set(key, { ...(m.get(key) ?? {}), [dim]: value }));

  const detach = (e: Edits, key: TrackKey): Edits => ({
    loose: e.loose.filter((l) => l.key !== key),
    songs: e.songs.map((s) => {
      const mine = s.edges.find((x) => x.child === key);
      if (mine === undefined) return s;
      // Its children move up to its parent: the branch stays in the song.
      return { ...s, edges: s.edges.filter((x) => x.child !== key).map((x) => (x.parent === key ? { ...x, parent: mine.parent } : x)) };
    }),
  });

  const match = (key: TrackKey, song: string, parent: TrackKey, how: Exclude<TrackHow, "root">): void =>
    setEdits((e) => {
      const d = detach(e, key);
      return { ...d, songs: d.songs.map((s) => (s.id === song ? { ...s, edges: [...s.edges, { child: key, parent, how, by: "manual" as const }] } : s)) };
    });

  const newTree = (key: TrackKey, title?: string): void =>
    setEdits((e) => {
      const d = detach(e, key);
      const t = view.tracks[key];
      const id = `song-new-${key}`;
      return { ...d, songs: [...d.songs, { id, title: title ?? t?.title ?? key, genre: t?.genre ?? null, root: key, edges: [] }] };
    });

  const unmatch = (key: TrackKey): void =>
    setEdits((e) => {
      if (e.songs.some((s) => s.root === key)) return e;
      const d = detach(e, key);
      return { ...d, loose: [...d.loose, { key, suggestions: [] }] };
    });

  return { placed, score, match, newTree, unmatch };
}
