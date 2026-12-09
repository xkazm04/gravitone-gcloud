// THE RUBRIC AS SONG TREES - the view contract the three prototype directions draw (spark
// rubric-song-trees, prototype round). One song is one tree: its root is the first track of the
// song, every other member hangs off a parent through HOW it came from it (a version pulled or
// edited from it, a master of it, a cover of it, a remake of it). A track is a take or a Suno
// clip; a clip and the take pulled from it are ONE track (lib/sound/trackFacts.ts's grouping).
//
// Wave 1 (2026-11-23): items are takes + Suno clips; hard links (parentId, coverId, clip<->take)
// place a track automatically, a same-title clip is only SUGGESTED and stays loose until the
// person confirms it; a score re-places best-first inside the song, a song's rating is its best
// track's mean, and the lanes sort by that rating. Wave 2: only a FULLY scored track rates its song
// or can be its pick (./place.ts). The served view is the store's (lib/sound/songTrees.ts, mapped by
// ./fromRead.ts) or, on the fixture side, ./fixture.ts; ./useTrees.ts lays the person's acts over it.
import type { BriefCheck } from "@gt/ui/components/audio/brief.ts";
import type { Ratings, RubricRead } from "@gt/ui/components/audio/rubric.ts";

/** How a member came from its parent; the root came from nothing. */
export type TrackHow = "root" | "version" | "master" | "cover" | "remake";
export const HOWS: readonly Exclude<TrackHow, "root">[] = ["version", "master", "cover", "remake"];

/** A track's key: `take:<id>` or `clip:<id>` (a clip with a pulled take keys on the clip). */
export type TrackKey = string;

export type TreeTrack = {
  readonly key: TrackKey;
  readonly ref: { readonly store: "take" | "clip"; readonly id: string };
  /** RubricCard's id (`@gt/ui/components/audio/Rubric.tsx` RubricTakeView): the key. */
  readonly id: string;
  readonly title: string;
  readonly provider: string;
  readonly verdict: "kept" | "rejected";
  readonly genre: string | null;
  /** ISO; the tie-break after rating, older first. */
  readonly createdAt: string;
  readonly durationS: number | null;
  readonly src: string | null;
  /** The song's suno.com page (the track menu's first item); null when none is known. */
  readonly sunoUrl: string | null;
  readonly ratings: Ratings;
  readonly rubric: RubricRead;
  readonly brief: BriefCheck;
};

/** One member's place: under `parent`, by `how`. `link` = a stored link placed it; `manual` = the person did. */
export type TreeEdge = { readonly child: TrackKey; readonly parent: TrackKey; readonly how: Exclude<TrackHow, "root">; readonly by: "link" | "manual" };

export type SongTree = {
  readonly id: string;
  readonly title: string;
  readonly genre: string | null;
  readonly root: TrackKey;
  readonly edges: readonly TreeEdge[];
};

/** Where a loose track might belong, and why the read thinks so. */
export type Suggestion = { readonly song: string; readonly parent: TrackKey; readonly how: Exclude<TrackHow, "root">; readonly why: "same title" | "same style" };

export type LooseTrack = { readonly key: TrackKey; readonly suggestions: readonly Suggestion[] };

export type SongTreeView = {
  readonly tracks: Readonly<Record<TrackKey, TreeTrack>>;
  readonly songs: readonly SongTree[];
  readonly loose: readonly LooseTrack[];
};

// --- placed: what a direction draws (./place.ts) ---

export type PlacedNode = {
  readonly track: TreeTrack;
  /** The song this node is drawn in. */
  readonly song: string;
  readonly how: TrackHow;
  readonly by: "link" | "manual" | null;
  readonly depth: number;
  /** The best mean in this node's subtree (itself included); null when nothing in it is scored. */
  readonly best: number | null;
  /** Best-first: the child whose subtree holds the higher mean leads; unscored last; then older first. */
  readonly children: readonly PlacedNode[];
  /** This track is its song's pick (the highest mean among its fully scored tracks). */
  readonly pick: boolean;
};

export type PlacedSong = {
  readonly song: SongTree;
  /** The song's overall rating: its best FULLY scored track's mean; null when none is. */
  readonly rating: number | null;
  readonly pick: TrackKey | null;
  readonly count: number;
  /** Tracks with every dimension scored. */
  readonly scored: number;
  readonly tree: PlacedNode;
};

export type PlacedLoose = LooseTrack & { readonly track: TreeTrack };

export type Placed = {
  /** Highest rating first; unrated songs last, by title. */
  readonly songs: readonly PlacedSong[];
  readonly loose: readonly PlacedLoose[];
  readonly total: number;
};
