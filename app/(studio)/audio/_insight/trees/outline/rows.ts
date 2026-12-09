// THE OUTLINE'S ROWS, pure (spark rubric-song-trees; the round-1 Outline, 2026-11-23). The placed
// songs (../place.ts) laid out as one flat list of rows the tree-table draws and the arrow keys
// walk: a song row, then - when the song is open - one row per track in its drawn (best-first)
// order, each carrying the rails its tree guides need. Sorting and filtering happen here, over the
// placed songs, so the placement rule stays the one in ../place.ts.
import { flatten, meanOf } from "../place.ts";
import type { PlacedNode, PlacedSong, TrackKey } from "../view.ts";

export type SortBy = "rating" | "unscored" | "recent";

export type SongRow = { readonly kind: "song"; readonly id: string; readonly song: PlacedSong; readonly open: boolean };
export type TrackRow = {
  readonly kind: "track";
  readonly id: string;
  readonly song: PlacedSong;
  readonly node: PlacedNode;
  /** One per ancestor level below the root: true when that ancestor has a later sibling (its rail runs on). */
  readonly rails: readonly boolean[];
  /** The last child of its parent (an elbow, not a tee). */
  readonly last: boolean;
};
export type Row = SongRow | TrackRow;

export const songRowId = (song: string): string => `s:${song}`;
export const trackRowId = (key: TrackKey): string => `t:${key}`;

const newest = (s: PlacedSong): string => flatten(s.tree).reduce((m, n) => (n.track.createdAt > m ? n.track.createdAt : m), "");

export function orderSongs(songs: readonly PlacedSong[], by: SortBy): readonly PlacedSong[] {
  if (by === "rating") return songs;
  const keyed = songs.map((s, i) => ({ s, i }));
  if (by === "unscored") keyed.sort((a, b) => Number(a.s.scored === a.s.count) - Number(b.s.scored === b.s.count) || a.i - b.i);
  else keyed.sort((a, b) => newest(b.s).localeCompare(newest(a.s)) || a.i - b.i);
  return keyed.map((k) => k.s);
}

/** A song matches when its title, genre, or any track's title or provider holds the query. */
export function filterSongs(songs: readonly PlacedSong[], q: string): readonly PlacedSong[] {
  const needle = q.trim().toLowerCase();
  if (needle === "") return songs;
  return songs.filter((s) => s.song.title.toLowerCase().includes(needle) || (s.song.genre ?? "").includes(needle) || flatten(s.tree).some((n) => n.track.title.toLowerCase().includes(needle) || n.track.provider.includes(needle)));
}

function treeRows(song: PlacedSong, n: PlacedNode, rails: readonly boolean[], last: boolean, out: TrackRow[]): void {
  out.push({ kind: "track", id: trackRowId(n.track.key), song, node: n, rails, last });
  n.children.forEach((c, i) => {
    const isLast = i === n.children.length - 1;
    // The root's children draw no rail for the root itself; deeper ones carry their parent's.
    treeRows(song, c, n.depth === 0 ? [] : [...rails, !last], isLast, out);
  });
}

export function rowsOf(songs: readonly PlacedSong[], open: ReadonlySet<string>): readonly Row[] {
  const out: Row[] = [];
  for (const s of songs) {
    const isOpen = open.has(s.song.id);
    out.push({ kind: "song", id: songRowId(s.song.id), song: s, open: isOpen });
    if (!isOpen) continue;
    const tracks: TrackRow[] = [];
    treeRows(s, s.tree, [], true, tracks);
    out.push(...tracks);
  }
  return out;
}

/** The means a song's tracks draw as mini-bars, in drawn order. */
export const meansOf = (s: PlacedSong): readonly { readonly key: TrackKey; readonly mean: number | null; readonly partial: boolean; readonly pick: boolean }[] =>
  flatten(s.tree).map((n) => ({ key: n.track.key, mean: meanOf(n.track), partial: n.track.rubric.scored > 0 && n.track.rubric.scored < n.track.rubric.of, pick: n.pick }));

/** "3d", "5w", "2mo" from an ISO instant. */
export function ageWord(iso: string, now: number): string {
  const days = Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));
  if (days < 1) return "today";
  if (days < 14) return `${days}d`;
  if (days < 60) return `${Math.floor(days / 7)}w`;
  return `${Math.floor(days / 30)}mo`;
}

/** m:ss, rounded to the second (a measured length is fractional: 119.96 s reads 2:00). */
export function durWord(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return "—";
  const whole = Math.max(0, Math.round(s));
  return `${Math.floor(whole / 60)}:${(whole % 60).toString().padStart(2, "0")}`;
}

/** A placed track's place in words: "master of …", for the desk's search hits. */
export type Target = { readonly song: string; readonly songTitle: string; readonly parent: TrackKey; readonly label: string; readonly depth: number };

export function targetsOf(songs: readonly PlacedSong[], q: string, limit: number): readonly Target[] {
  const hits = filterSongs(songs, q);
  const out: Target[] = [];
  for (const s of hits) {
    for (const n of flatten(s.tree)) {
      out.push({ song: s.song.id, songTitle: s.song.title, parent: n.track.key, label: n.how === "root" ? s.song.title : `${n.how} · ${n.track.provider} · ${n.track.createdAt.slice(0, 10)}`, depth: n.depth });
      if (out.length >= limit) return out;
    }
  }
  return out;
}
