// SONG TREES, PLACED - pure. The one rule the outline draws (wave 1, 2026-11-23): inside a
// song the best-rated branch leads, a song's rating is its best track's mean, songs sort by it.
// Deterministic: equal means break on createdAt (older first) then key, so the same input always
// draws the same tree (canvas-graph: layout determinism including tie-breaking).
import { readRubric, rubricMean, type Ratings } from "@gt/ui/components/audio/rubric.ts";

import type { Placed, PlacedNode, PlacedSong, SongTree, SongTreeView, TrackHow, TrackKey, TreeEdge, TreeTrack } from "./view.ts";

const byBest = (a: { best: number | null; track: TreeTrack }, b: { best: number | null; track: TreeTrack }): number => {
  if (a.best !== b.best) {
    if (a.best === null) return 1;
    if (b.best === null) return -1;
    return b.best - a.best;
  }
  return a.track.createdAt.localeCompare(b.track.createdAt) || a.track.key.localeCompare(b.track.key);
};

/** A track with the person's newer ratings laid over the served ones. */
export function rated(t: TreeTrack, over: Ratings | undefined): TreeTrack {
  if (over === undefined) return t;
  const ratings = { ...t.ratings, ...over };
  return { ...t, ratings, rubric: readRubric({ kind: "music", loop: null, verdict: t.verdict, ratings }) };
}

export const meanOf = (t: TreeTrack): number | null => rubricMean("music", t.ratings);

function grow(song: string, key: TrackKey, how: TrackHow, by: TreeEdge["by"] | null, depth: number, kids: ReadonlyMap<TrackKey, readonly TreeEdge[]>, tracks: (k: TrackKey) => TreeTrack | undefined, seen: Set<TrackKey>): PlacedNode | null {
  const track = tracks(key);
  if (track === undefined || seen.has(key)) return null;
  seen.add(key);
  const children = (kids.get(key) ?? [])
    .map((e) => grow(song, e.child, e.how, e.by, depth + 1, kids, tracks, seen))
    .filter((n): n is PlacedNode => n !== null)
    .sort(byBest);
  const own = meanOf(track);
  const best = [own, ...children.map((c) => c.best)].reduce<number | null>((m, v) => (v === null ? m : m === null ? v : Math.max(m, v)), null);
  return { track, song, how, by, depth, best, children, pick: false };
}

function markPick(n: PlacedNode, pick: TrackKey | null): PlacedNode {
  return { ...n, pick: n.track.key === pick, children: n.children.map((c) => markPick(c, pick)) };
}

function walk(n: PlacedNode, f: (n: PlacedNode) => void): void {
  f(n);
  for (const c of n.children) walk(c, f);
}

/** Every node of a placed tree, depth-first in drawn order. */
export function flatten(n: PlacedNode): PlacedNode[] {
  const out: PlacedNode[] = [];
  walk(n, (x) => out.push(x));
  return out;
}

function placeSong(song: SongTree, tracks: (k: TrackKey) => TreeTrack | undefined): PlacedSong | null {
  const kids = new Map<TrackKey, TreeEdge[]>();
  for (const e of song.edges) kids.set(e.parent, [...(kids.get(e.parent) ?? []), e]);
  const tree = grow(song.id, song.root, "root", null, 0, kids, tracks, new Set());
  if (tree === null) return null;
  let pick: TrackKey | null = null;
  let top: number | null = null;
  let count = 0;
  let scored = 0;
  walk(tree, (n) => {
    count++;
    if (n.track.rubric.scored === n.track.rubric.of) scored++;
    // Wave 2 (2026-11-23): only a FULLY scored track rates its song or can be its pick.
    const full = n.track.rubric.scored === n.track.rubric.of;
    const m = full ? meanOf(n.track) : null;
    if (m !== null && (top === null || m > top)) {
      top = m;
      pick = n.track.key;
    }
  });
  return { song, rating: top, pick, count, scored, tree: markPick(tree, pick) };
}

export function place(view: SongTreeView, over: ReadonlyMap<TrackKey, Ratings>): Placed {
  const tracks = (k: TrackKey): TreeTrack | undefined => {
    const t = view.tracks[k];
    return t === undefined ? undefined : rated(t, over.get(k));
  };
  const songs = view.songs
    .map((s) => placeSong(s, tracks))
    .filter((s): s is PlacedSong => s !== null)
    .sort((a, b) => {
      if (a.rating !== b.rating) {
        if (a.rating === null) return 1;
        if (b.rating === null) return -1;
        return b.rating - a.rating;
      }
      return a.song.title.localeCompare(b.song.title);
    });
  const loose = view.loose.flatMap((l) => {
    const track = tracks(l.key);
    return track === undefined ? [] : [{ ...l, track }];
  });
  return { songs, loose, total: songs.reduce((n, s) => n + s.count, 0) + loose.length };
}
