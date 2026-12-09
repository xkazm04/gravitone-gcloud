// A PERSON'S TREE ACTS, LAID OVER THE SERVED VIEW - pure (spark rubric-song-trees WP2). The outline is
// optimistic: an act is drawn at once as an op over the view the server served, and the op leaves the
// list when the store refuses it (the act goes back) or when a re-read serves a view that already holds
// it. Folding the ops over the served view every time - rather than editing a copy - is what lets one
// refused act go back without undoing the act made after it.
//
// The store's rules, held here too so a refused act is not even drawn: a root is never matched elsewhere
// or sent back (a song is not moved by its root); a track sent back keeps the suggestions the read gave
// it, or - had it none, being placed when read - gets one for every song whose root shares its title.
import { titleKey } from "./fromRead.ts";
import type { LooseTrack, SongTree, SongTreeView, Suggestion, TrackHow, TrackKey, TreeEdge } from "./view.ts";

export type How = Exclude<TrackHow, "root">;

export type TreeOp =
  | { readonly kind: "match"; readonly key: TrackKey; readonly song: string; readonly parent: TrackKey; readonly how: How }
  | { readonly kind: "new"; readonly key: TrackKey; readonly song: string; readonly title?: string }
  | { readonly kind: "unmatch"; readonly key: TrackKey };

export type Edits = { readonly songs: readonly SongTree[]; readonly loose: readonly LooseTrack[] };

/**
 * The id a new tree is drawn under until the store names it; the fixture side's act answers the same id, so
 * it is kept there. Shaped as a stored id (`st-` + 12 hex: FNV-1a over the key, 48 bits) because a later
 * match into this song crosses @gt/domain/songTree's door, which takes no other shape.
 */
export function newSongId(key: TrackKey): string {
  let h = 0xcbf29ce484222325n;
  for (const c of key) h = ((h ^ BigInt(c.codePointAt(0) ?? 0)) * 0x100000001b3n) & 0xffffffffffffn;
  return `st-${h.toString(16).padStart(12, "0")}`;
}

export const isRoot = (e: Edits, key: TrackKey): boolean => e.songs.some((s) => s.root === key);

/**
 * A suggestion may name a song that does not exist yet: `derived:<peer>`, where the peer is another LOOSE track of
 * the same title (lib/sound/songTrees.ts, 2026-11-23). Matching into it starts a tree rooted at the peer and puts
 * the track under it - the store does both in one act. The peer's key, or null when `song` is no such song.
 */
export function peerOf(e: Edits, song: string): TrackKey | null {
  if (!song.startsWith("derived:") || e.songs.some((s) => s.id === song)) return null;
  const k = song.slice("derived:".length);
  return e.loose.some((l) => l.key === k) ? k : null;
}

/** Why the store would refuse this op, in its words; null when it would not. */
export function refusalOf(e: Edits, op: TreeOp): string | null {
  if (op.kind === "new") return isRoot(e, op.key) ? "this track is already a song's root" : null;
  if (isRoot(e, op.key)) return op.kind === "match" ? "a song's root cannot be matched into another song" : "a song's root cannot be sent back";
  if (op.kind === "match") {
    if (op.parent === op.key) return "a track cannot be its own parent";
    if (branchOf(e, op.key).has(op.parent)) return "a track cannot move under its own branch";
    const peer = peerOf(e, op.song);
    if (peer !== null) return op.parent === peer ? null : "a new song's first track is its parent";
    if (!e.songs.some((s) => s.id === op.song)) return `no song ${op.song}`;
  }
  return null;
}

/** Every track under `key`, in any song (the branch that travels with it when it moves). */
export function branchOf(e: Edits, key: TrackKey): ReadonlySet<TrackKey> {
  const out = new Set<TrackKey>();
  const song = e.songs.find((s) => s.edges.some((x) => x.child === key));
  if (song === undefined) return out;
  for (let grew = true; grew; ) {
    grew = false;
    for (const x of song.edges) if ((x.parent === key || out.has(x.parent)) && !out.has(x.child)) {
      out.add(x.child);
      grew = true;
    }
  }
  return out;
}

/** A placed track moved: it and its branch leave their song (the store's matchTrack moves the descendants with it). */
function lift(e: Edits, key: TrackKey): { readonly e: Edits; readonly branch: readonly TreeEdge[] } {
  const under = branchOf(e, key);
  const branch = e.songs.flatMap((s) => s.edges.filter((x) => under.has(x.child)));
  return { e: { ...e, songs: e.songs.map((s) => ({ ...s, edges: s.edges.filter((x) => x.child !== key && !under.has(x.child)) })) }, branch };
}

/** Out of every song and the loose pile; its children move up to its parent, so a branch stays in the song. */
function detach(e: Edits, key: TrackKey): Edits {
  return {
    loose: e.loose.filter((l) => l.key !== key),
    songs: e.songs.map((s) => {
      const mine = s.edges.find((x) => x.child === key);
      if (mine === undefined) return s;
      return { ...s, edges: s.edges.filter((x) => x.child !== key).map((x) => (x.parent === key ? { ...x, parent: mine.parent } : x)) };
    }),
  };
}

function suggestionsFor(served: SongTreeView, e: Edits, key: TrackKey): readonly Suggestion[] {
  const kept = served.loose.find((l) => l.key === key)?.suggestions;
  if (kept !== undefined && kept.length > 0) return kept;
  const t = served.tracks[key];
  if (t === undefined) return [];
  const title = titleKey(t.title);
  return e.songs.filter((s) => s.root !== key && titleKey(served.tracks[s.root]?.title ?? s.title) === title).map((s) => ({ song: s.id, parent: s.root, how: "version" as const, why: "same title" as const }));
}

export function applyOp(served: SongTreeView, e: Edits, op: TreeOp): Edits {
  if (refusalOf(e, op) !== null) return e;
  if (op.kind === "match") {
    const peer = peerOf(e, op.song);
    const into = peer === null ? e : applyOp(served, e, { kind: "new", key: peer, song: op.song });
    // A placed track moves with its branch; a loose one leaves the pile.
    const placed = into.songs.some((s) => s.edges.some((x) => x.child === op.key));
    const { e: d, branch } = placed ? lift(into, op.key) : { e: detach(into, op.key), branch: [] };
    return { ...d, songs: d.songs.map((s) => (s.id === op.song ? { ...s, edges: [...s.edges, { child: op.key, parent: op.parent, how: op.how, by: "manual" as const }, ...branch] } : s)) };
  }
  if (op.kind === "new") {
    const d = detach(e, op.key);
    const t = served.tracks[op.key];
    return { ...d, songs: [...d.songs, { id: op.song, title: op.title ?? t?.title ?? op.key, genre: t?.genre ?? null, root: op.key, edges: [] }] };
  }
  const d = detach(e, op.key);
  return { ...d, loose: [...d.loose, { key: op.key, suggestions: suggestionsFor(served, d, op.key) }] };
}

export function editsOf(served: SongTreeView, ops: readonly TreeOp[]): Edits {
  return ops.reduce<Edits>((e, op) => applyOp(served, e, op), { songs: served.songs, loose: served.loose });
}
