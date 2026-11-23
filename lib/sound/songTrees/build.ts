// THE SONG-TREE READ, PURE (spark rubric-song-trees WP1): the held takes, clips, clip<->take links and sidecar in,
// the tracks, songs and loose tracks out - plus the pointers the acts judge against. No I/O, so one build serves
// the read (lib/sound/songTrees.ts readSongTrees) and every act's judgement under the lock.
//
// THE RULES, in the order they apply:
//   1. TRACKS. A live (not archived) judged music take that is not a fixture; a live kept Suno clip. A take pulled
//      from a held clip (the suno-facts link, else a suno take's own songId - lib/sound/trackFacts.ts's rule) is that
//      clip's track, keyed `clip:<id>`; its take is the one scored and played (the kept one first, then the newest).
//   2. LINKS. A take's parentId places it under the parent's track: how "master" when its origin is master, "cover"
//      when it is a cover take (a cover's remix under its winner), else "version". A cover take with no parentId
//      goes under its cover's winner (the cover's local render - lib/sound/cover/continue.ts) when that is held.
//   3. THE SIDECAR wins over a link: a member sits under its recorded parent, or under its tree's root when that
//      parent is gone or has left the tree. A tree whose recorded root is gone is rooted at its oldest live member.
//      A key in `loose` has its link cut. A link from a track outside the sidecar into a stored tree extends it.
//   4. SONGS. Every top of a pointer chain with something under it is a song: a sidecar tree's id, else
//      `derived:<root key>`. A track in no song is loose, with a suggestion for each song whose root's title (or the
//      tree's own title) is its own (case- and whitespace-insensitive). Never an automatic match.
import type { SongTreeFile, TrackHow, TrackKey } from "@gt/domain/songTree";

import type { SunoClip } from "../../suno/types.ts";
import { isArchived } from "../archive.ts";
import { takeFileHref } from "../takeHref.ts";
import type { SoundTake } from "../types.ts";

import type { LooseSuggestion, SongEdge, SongRead, SongTrack, SongTreeRead } from "../songTrees.ts";

export type Held = {
  readonly takes: readonly SoundTake[];
  readonly clips: readonly SunoClip[];
  /** take id -> the Suno songId it was pulled from (lib/sound/suno/facts.ts pulledTakesBySunoClip, inverted). */
  readonly songOf: ReadonlyMap<string, string>;
  readonly file: SongTreeFile;
};

export type Placed = { readonly parent: TrackKey; readonly how: TrackHow; readonly by: "link" | "manual" };

export type Built = {
  readonly read: SongTreeRead;
  /** Each placed track's parent, after every rule above. */
  readonly parentOf: ReadonlyMap<TrackKey, Placed>;
  /** The stored link alone (rule 2), before the sidecar. */
  readonly linkOf: ReadonlyMap<TrackKey, Placed>;
  readonly songOfKey: ReadonlyMap<TrackKey, string>;
  readonly songById: ReadonlyMap<string, SongRead>;
  /** The keys directly under each key. */
  readonly childrenOf: ReadonlyMap<TrackKey, readonly TrackKey[]>;
};

export const DERIVED = "derived:";
export const titleKey = (t: string): string => t.toLowerCase().replace(/\s+/g, "");

const isJudged = (t: SoundTake): t is SoundTake & { verdict: "kept" | "rejected" } => t.verdict === "kept" || t.verdict === "rejected";

function takeTrack(t: SoundTake & { verdict: "kept" | "rejected" }, key: TrackKey, clip: SunoClip | undefined): SongTrack {
  const clipGenre = clip?.lane?.axis === "genre" && clip.lane.value !== "" ? clip.lane.value : null;
  return {
    key,
    ref: { store: "take", id: t.id },
    title: t.title,
    provider: t.provider,
    verdict: t.verdict,
    genre: t.group ?? clipGenre,
    createdAt: clip === undefined ? t.createdAt : new Date(Math.min(clip.createdAt, Date.parse(t.createdAt) || clip.createdAt)).toISOString(),
    durationS: t.measured?.durationS ?? t.durationS ?? clip?.durationS ?? null,
    src: t.file === null ? (clip?.audioUrl || null) : takeFileHref(t.id),
    sunoUrl: clip?.url || t.sunoUrl || null,
    ratings: { ...t.ratings },
  };
}

function clipTrack(c: SunoClip): SongTrack {
  return {
    key: `clip:${c.id}`,
    ref: { store: "clip", id: c.id },
    title: c.title.trim() === "" ? c.songId : c.title,
    provider: "suno",
    verdict: "kept",
    genre: c.lane?.axis === "genre" && c.lane.value !== "" ? c.lane.value : null,
    createdAt: new Date(c.createdAt).toISOString(),
    durationS: c.durationS,
    src: c.audioUrl || null,
    sunoUrl: c.url || null,
    ratings: { ...(c.ratings ?? {}) },
  };
}

const linkHow = (t: SoundTake): TrackHow => (t.origin === "master" ? "master" : t.origin === "cover" ? "cover" : "version");

export function buildSongTrees(h: Held): Built {
  const clips = h.clips.filter((c) => c.verdict === "keep" && !isArchived(c));
  const clipBySong = new Map(clips.map((c) => [c.songId, c] as const));
  const takes = h.takes.filter((t): t is SoundTake & { verdict: "kept" | "rejected" } => t.kind === "music" && t.origin !== "fixture" && !isArchived(t) && isJudged(t));

  // 1. tracks
  const keyOfTake = new Map<string, TrackKey>();
  const takeOfClip = new Map<string, SoundTake & { verdict: "kept" | "rejected" }>();
  for (const t of takes) {
    const song = h.songOf.get(t.id) ?? (t.provider === "suno" && t.songId ? t.songId : null);
    const clip = song === null ? undefined : clipBySong.get(song);
    if (clip === undefined) {
      keyOfTake.set(t.id, `take:${t.id}`);
      continue;
    }
    keyOfTake.set(t.id, `clip:${clip.id}`);
    const held = takeOfClip.get(clip.id);
    const better = held === undefined || (t.verdict === "kept" && held.verdict !== "kept") || (t.verdict === held.verdict && t.createdAt > held.createdAt);
    if (better) takeOfClip.set(clip.id, t);
  }
  const tracks: Record<TrackKey, SongTrack> = {};
  for (const t of takes) if (keyOfTake.get(t.id) === `take:${t.id}`) tracks[`take:${t.id}`] = takeTrack(t, `take:${t.id}`, undefined);
  for (const c of clips) {
    const t = takeOfClip.get(c.id);
    tracks[`clip:${c.id}`] = t === undefined ? clipTrack(c) : takeTrack(t, `clip:${c.id}`, c);
  }
  const live = (k: TrackKey | null | undefined): k is TrackKey => k != null && tracks[k] !== undefined;
  const age = (k: TrackKey): string => tracks[k]!.createdAt;

  // 2. links
  const linkOf = new Map<TrackKey, Placed>();
  const winnerOf = new Map<string, TrackKey>();
  for (const t of takes) if (t.origin === "cover" && t.coverId !== undefined && t.provider === "local" && !winnerOf.has(t.coverId)) winnerOf.set(t.coverId, keyOfTake.get(t.id)!);
  for (const t of [...takes].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const child = keyOfTake.get(t.id)!;
    if (linkOf.has(child)) continue;
    const viaParent = t.parentId === null ? undefined : keyOfTake.get(t.parentId);
    const viaCover = t.origin === "cover" && t.coverId !== undefined ? winnerOf.get(t.coverId) : undefined;
    const parent = viaParent ?? viaCover;
    if (parent !== undefined && parent !== child) linkOf.set(child, { parent, how: viaParent !== undefined ? linkHow(t) : "cover", by: "link" });
  }

  // 3. the sidecar
  const treeIds = new Set(h.file.trees.map((t) => t.id));
  const members = Object.entries(h.file.members).filter(([k, m]) => live(k as TrackKey) && treeIds.has(m.tree)) as [TrackKey, (typeof h.file.members)[TrackKey]][];
  const memberOf = new Map(members);
  const rootOfTree = new Map<string, TrackKey>();
  for (const [k, m] of members) if (m.parent === null && !rootOfTree.has(m.tree)) rootOfTree.set(m.tree, k);
  for (const [k, m] of [...members].sort((a, b) => age(a[0]).localeCompare(age(b[0])))) if (!rootOfTree.has(m.tree)) rootOfTree.set(m.tree, k);
  const roots = new Set(rootOfTree.values());
  const cut = new Set(h.file.loose ?? []);

  const parentOf = new Map<TrackKey, Placed>();
  for (const k of Object.keys(tracks) as TrackKey[]) {
    if (roots.has(k)) continue;
    const m = memberOf.get(k);
    if (m !== undefined) {
      const root = rootOfTree.get(m.tree)!;
      parentOf.set(k, live(m.parent) && m.parent !== k ? { parent: m.parent, how: m.how ?? "version", by: "manual" } : { parent: root, how: m.how ?? "version", by: "manual" });
    } else if (!cut.has(k)) {
      const l = linkOf.get(k);
      if (l !== undefined) parentOf.set(k, l);
    }
  }

  const topOf = (k: TrackKey): TrackKey => {
    const seen = new Set<TrackKey>([k]);
    let at = k;
    for (let p = parentOf.get(at); p !== undefined; p = parentOf.get(at)) {
      if (seen.has(p.parent)) {
        // A cycle (a hand-edited file, links that loop): cut it where it closes - a member back to its tree's root.
        const m = memberOf.get(at);
        if (m !== undefined) parentOf.set(at, { parent: rootOfTree.get(m.tree)!, how: m.how ?? "version", by: "manual" });
        else parentOf.delete(at);
        return topOf(k);
      }
      seen.add(p.parent);
      at = p.parent;
    }
    return at;
  };
  // A member whose chain no longer reaches its own tree's root goes under that root.
  for (const [k, m] of members) {
    const root = rootOfTree.get(m.tree)!;
    if (k !== root && topOf(k) !== root) parentOf.set(k, { parent: root, how: m.how ?? "version", by: "manual" });
  }

  // 4. songs (every chain walked once more first, so a cycle is cut before the children are counted)
  for (const k of Object.keys(tracks) as TrackKey[]) topOf(k);
  const childrenOf = new Map<TrackKey, TrackKey[]>();
  for (const [k, p] of parentOf) childrenOf.set(p.parent, [...(childrenOf.get(p.parent) ?? []), k]);
  const treeOfRoot = new Map([...rootOfTree].map(([tree, root]) => [root, tree] as const));
  const songOfKey = new Map<TrackKey, string>();
  const keysOfSong = new Map<string, TrackKey[]>();
  for (const k of Object.keys(tracks) as TrackKey[]) {
    const top = topOf(k);
    const id = treeOfRoot.get(top) ?? (childrenOf.has(top) ? `${DERIVED}${top}` : undefined);
    if (id === undefined) continue;
    songOfKey.set(k, id);
    keysOfSong.set(id, [...(keysOfSong.get(id) ?? []), k]);
  }
  const titleOfTree = new Map(h.file.trees.map((t) => [t.id, t.title] as const));
  const songs: SongRead[] = [];
  for (const [id, keys] of keysOfSong) {
    const root = id.startsWith(DERIVED) ? (id.slice(DERIVED.length) as TrackKey) : rootOfTree.get(id)!;
    const byAge = [...keys].sort((a, b) => age(a).localeCompare(age(b)));
    const edges: SongEdge[] = byAge.flatMap((k) => {
      const p = parentOf.get(k);
      return k === root || p === undefined ? [] : [{ child: k, parent: p.parent, how: p.how, by: p.by }];
    });
    const genre = tracks[root]!.genre ?? byAge.map((k) => tracks[k]!.genre).find((g) => g !== null) ?? null;
    songs.push({ id, title: titleOfTree.get(id) ?? tracks[root]!.title, genre, root, edges });
  }
  songs.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));

  const looseKeys = (Object.keys(tracks) as TrackKey[]).filter((k) => !songOfKey.has(k)).sort((a, b) => age(a).localeCompare(age(b)));
  // The oldest loose track of each title: a loose peer is suggested under it as `derived:<its key>`, a song
  // matchTrack starts on accept (real data today has no linked takes, so peers are the only titles to meet).
  const eldest = new Map<string, TrackKey>();
  for (const k of looseKeys) {
    const t = titleKey(tracks[k]!.title);
    if (t !== "" && !eldest.has(t)) eldest.set(t, k);
  }
  const loose = looseKeys.map((k) => {
    const mine = titleKey(tracks[k]!.title);
    if (mine === "") return { key: k, suggestions: [] };
    const suggestions: LooseSuggestion[] = songs.filter((s) => titleKey(tracks[s.root]!.title) === mine || titleKey(s.title) === mine).map((s) => ({ song: s.id, parent: s.root, how: "version", why: "same title" }));
    const peer = eldest.get(mine);
    if (suggestions.length === 0 && peer !== undefined && peer !== k) suggestions.push({ song: `${DERIVED}${peer}`, parent: peer, how: "remake", why: "same title" });
    return { key: k, suggestions };
  });

  return {
    read: { tracks, songs, loose },
    parentOf,
    linkOf,
    songOfKey,
    songById: new Map(songs.map((s) => [s.id, s] as const)),
    childrenOf,
  };
}
