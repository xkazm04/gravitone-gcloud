import "server-only";

// SONG TREES, THE STORE SIDE (spark rubric-song-trees WP1) - STUB with the final signatures (WP0, Director).
//
// The read: every LIVE music take (judged: kept or rejected) and every LIVE kept Suno clip, read once each;
// a clip and the take pulled from it are one track keyed on the clip (lib/sound/suno/facts.ts
// pulledTakesBySunoClip, else lib/sound/trackFacts.ts's songId rule). Edges derive from stored links - a
// take's parentId (how "master" when the take's origin is master, else "version"), a cover take's coverId
// (how "cover", under the take that is the cover's source when one is in the store) - and the sidecar
// `<sound store>/song-trees.json` (@gt/domain/songTree SongTreeFile) overrides and extends them: a member's
// recorded parent wins over a derived one. A connected set of derived edges with no sidecar tree is a song
// whose id is `derived:<root key>`, rooted at its oldest member; a track in no tree is LOOSE, with a
// suggestion for every song whose root's title equals its own (trimmed, case- and space-insensitive) -
// never an automatic match.
//
// The acts: each writes the sidecar under the sound store's lock (tmp + rename) and appends ONE kernel event
// keyed `song-tree:<opId>` (song.tree.matched | song.tree.created | song.tree.unmatched). Matching into a
// `derived:` song first records that song as a sidecar tree (its root a member with parent null), so a
// derived song becomes a stored one the moment a person adds to it. A root cannot be matched elsewhere or
// unmatched (refused in the store's words). scoreTrack writes the TAKE when the track has one (rateTake:
// takes.json + ledger + take.rated, unchanged) and otherwise the CLIP (SunoClip.ratings, merged; clip.rated).
// Fixture mode refuses every write (the fixture side's acts are the app's, in memory).
import { err, type Result } from "@gt/domain/errors";
import type { MatchInput, NewTreeInput, ScoreTrackInput, TrackHow, TrackKey, UnmatchInput } from "@gt/domain/songTree";

export type SongTrack = {
  readonly key: TrackKey;
  readonly ref: { readonly store: "take" | "clip"; readonly id: string };
  readonly title: string;
  readonly provider: string;
  readonly verdict: "kept" | "rejected";
  /** The house genre (a clip's lane, a take's group); null when none. */
  readonly genre: string | null;
  readonly createdAt: string;
  readonly durationS: number | null;
  /** A take's file href (lib/sound/takeHref.ts), else the clip's audio url; null when neither plays. */
  readonly src: string | null;
  readonly ratings: Readonly<Record<string, number | null>>;
};

export type SongEdge = { readonly child: TrackKey; readonly parent: TrackKey; readonly how: TrackHow; readonly by: "link" | "manual" };
/** `id` is a sidecar tree id (st-<12hex>) or `derived:<root key>`. */
export type SongRead = { readonly id: string; readonly title: string; readonly genre: string | null; readonly root: TrackKey; readonly edges: readonly SongEdge[] };
export type LooseSuggestion = { readonly song: string; readonly parent: TrackKey; readonly how: TrackHow; readonly why: "same title" };
export type SongTreeRead = {
  readonly tracks: Readonly<Record<TrackKey, SongTrack>>;
  readonly songs: readonly SongRead[];
  readonly loose: readonly { readonly key: TrackKey; readonly suggestions: readonly LooseSuggestion[] }[];
};

const NOT_BUILT = "song trees: not built yet (WP1)";

export async function readSongTrees(): Promise<Result<SongTreeRead>> {
  return err("unavailable", NOT_BUILT);
}

/** Put `key` under `parent` in `tree` by `how`; returns the tree id it landed in (a derived tree gets a stored id). */
export async function matchTrack(_input: MatchInput): Promise<Result<{ readonly tree: string }>> {
  return err("unavailable", NOT_BUILT);
}

/** Start a new tree rooted at `key` (moving it out of any tree it was in). */
export async function newSongTree(_input: NewTreeInput): Promise<Result<{ readonly tree: string }>> {
  return err("unavailable", NOT_BUILT);
}

/** Send a non-root member back to loose; its children move up to its parent. */
export async function unmatchTrack(_input: UnmatchInput): Promise<Result<{ readonly key: TrackKey }>> {
  return err("unavailable", NOT_BUILT);
}

/** Score a track's dimensions; returns the ratings as stored after the merge. */
export async function scoreTrack(_input: ScoreTrackInput): Promise<Result<{ readonly ratings: Readonly<Record<string, number | null>> }>> {
  return err("unavailable", NOT_BUILT);
}
