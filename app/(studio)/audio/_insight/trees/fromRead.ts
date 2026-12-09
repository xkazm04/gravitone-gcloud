// THE STORE'S SONG TREES AS THE VIEW THE OUTLINE DRAWS - pure (spark rubric-song-trees WP2). The read
// (lib/sound/songTrees.ts `readSongTrees`) speaks store words: a track's bag of ratings, a song's stored
// or derived id, its edges. The outline draws `SongTreeView` (./view.ts): each track keyed on its
// TrackKey and shaped as RubricCard's take, so the rubric breakdown is read here, once, by the same
// `readRubric` the sfx pile uses. The brief is unasked: a song-tree track carries no tempo/key/length
// request to hold its bytes against (the takes' measure stays the sfx pile's).
import { briefCheck } from "@gt/ui/components/audio/brief.ts";
import { readRubric } from "@gt/ui/components/audio/rubric.ts";

import type { SongTrack, SongTreeRead } from "../../../../../lib/sound/songTrees.ts";
import type { SongTreeView, TrackKey, TreeTrack } from "./view.ts";

const UNASKED = briefCheck("music", { tempoBpm: null, key: null, durationS: null }, null);

export function treeTrackOf(t: SongTrack): TreeTrack {
  return {
    key: t.key,
    ref: t.ref,
    id: t.key,
    title: t.title,
    provider: t.provider,
    verdict: t.verdict,
    genre: t.genre,
    createdAt: t.createdAt,
    durationS: t.durationS,
    src: t.src,
    sunoUrl: t.sunoUrl,
    ratings: t.ratings,
    rubric: readRubric({ kind: "music", loop: null, verdict: t.verdict, ratings: t.ratings }),
    brief: UNASKED,
  };
}

export function songTreeViewOf(r: SongTreeRead): SongTreeView {
  const tracks: Record<TrackKey, TreeTrack> = {};
  for (const t of Object.values(r.tracks)) tracks[t.key] = treeTrackOf(t);
  return {
    tracks,
    songs: r.songs.map((s) => ({ id: s.id, title: s.title, genre: s.genre, root: s.root, edges: s.edges.map((e) => ({ child: e.child, parent: e.parent, how: e.how, by: e.by })) })),
    loose: r.loose.map((l) => ({ key: l.key, suggestions: l.suggestions.map((g) => ({ song: g.song, parent: g.parent, how: g.how, why: g.why })) })),
  };
}

/** Same title, trimmed, case- and space-insensitive: the read's suggestion rule, for a track sent back. */
export const titleKey = (t: string): string => t.trim().toLowerCase().replace(/\s+/g, " ");
