import "server-only";

// SONG TREES, THE STORE SIDE (spark rubric-song-trees WP1). The pure build is ./songTrees/build.ts (its header holds
// the read's rules in full), the sidecar's file ./songTrees/sidecar.ts; this file is the read and the acts.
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
//
// Beyond WP0's wording: a cover's remix (a cover take with a parentId) is "cover" under its winner, and a cover take
// with no parentId goes under its cover's winner when that is held; a track sent back to loose whose stored link
// would place it again is listed in the sidecar's `loose` (its link cut); a person's track moving out of a tree
// (unmatch, or a new tree from a non-root) leaves its children under its own parent, recorded as members. A replayed
// op id - its event already in the ledger - answers from the read and writes nothing. Each act takes an optional
// trailing `ctx` ({ actor, now }): a Server Action passes its session's actor; the default is the operator.
import { createHash } from "node:crypto";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { parseMatchInput, parseNewTreeInput, parseScoreTrackInput, parseUnmatchInput, type MatchInput, type NewTreeInput, type ScoreTrackInput, type TrackHow, type TrackKey, type UnmatchInput } from "@gt/domain/songTree";
import { appendOnce, hasKey } from "@gt/kernel/ingest";
import type { Store } from "@gt/kernel/store";
import { checkRatings, rubricMean } from "@gt/ui/components/audio/rubric.ts";

import { FIXTURE_MODE } from "../fixtures/mode.ts";
import { kernel } from "../kernelStore.ts";
import { isArchived } from "./archive.ts";
import { rateTake } from "./rubric.ts";
import { buildSongTrees, DERIVED, type Built } from "./songTrees/build.ts";
import { draftOf, readSidecar, writeSidecar, type Draft } from "./songTrees/sidecar.ts";
import { readTakes, soundFailure, withStore, writeJsonAtomic } from "./store.ts";
import { pulledTakesBySunoClip } from "./suno/facts.ts";
import { applyClipPatch, readSuno, sunoFile } from "./suno/store.ts";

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
  /** The song's suno.com page: the clip's own url, else a link recorded on the take; null when neither. */
  readonly sunoUrl: string | null;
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

/** Who acted and when. Optional and trailing, so a caller that binds a session passes its actor; the default is the operator. */
export type ActCtx = { readonly actor?: Actor; readonly now?: Date };

const OPERATOR: Actor = { kind: "operator", id: "operator" };
const FIXTURE_REFUSAL = "the fixture studio keeps its song trees in memory; the sound store is not written";

const eventKey = (opId: string): string => `song-tree:${opId}`;
/** A tree id minted from the act's op id, so a replayed act names the same tree. */
const treeIdOf = (seed: string): string => `st-${createHash("sha256").update(seed).digest("hex").slice(0, 12)}`;
const titleOf = (t: string, fallback: string): string => t.trim().slice(0, 80).trim() || fallback;

/** take id -> the Suno song it was pulled from (the suno-facts sidecar, inverted). */
async function songLinks(): Promise<ReadonlyMap<string, string>> {
  const bySong = await pulledTakesBySunoClip();
  return new Map([...bySong].map(([song, take]) => [take, song] as const));
}

async function built(): Promise<Result<Built>> {
  try {
    const [takes, suno, songOf, file] = await Promise.all([readTakes(), readSuno(), songLinks(), readSidecar()]);
    if (!file.ok) return file;
    return ok(buildSongTrees({ takes: takes.takes, clips: suno.clips, songOf, file: file.value }));
  } catch (e) {
    return soundFailure(e);
  }
}

export async function readSongTrees(): Promise<Result<SongTreeRead>> {
  const b = await built();
  return b.ok ? ok(b.value.read) : b;
}

/* ── the tree acts ────────────────────────────────────────────────────────── */

type TreeEvent = { readonly type: "song.tree.matched" | "song.tree.created" | "song.tree.unmatched"; readonly subject: { readonly kind: string; readonly id: string }; readonly data: Record<string, unknown> };
type Planned<T> = { readonly value: T; readonly event: TreeEvent };

/**
 * One act: refused in fixture mode; a replayed op id (its event already in the ledger) answers from the read and
 * writes nothing; otherwise the plan judges the build under the sound store's lock, the sidecar is written (tmp +
 * rename), and the event is appended once - the store first, as lib/sound/rubric.ts orders it.
 */
async function treeAct<T>(opId: string, replay: (b: Built) => T, plan: (b: Built, d: Draft, at: string) => Result<Planned<T>>, ctx: ActCtx): Promise<Result<T>> {
  if (FIXTURE_MODE) return err("refused", FIXTURE_REFUSAL);
  const k = kernel();
  if (!k.ok) return k;
  const store: Store = k.value.store;
  const seen = hasKey(store, eventKey(opId));
  if (!seen.ok) return seen;
  if (seen.value) {
    const b = await built();
    return b.ok ? ok(replay(b.value)) : b;
  }
  const at = (ctx.now ?? new Date()).toISOString();
  let landed: Result<Planned<T>>;
  try {
    landed = await withStore(async (tx): Promise<Result<Planned<T>>> => {
      const [{ takes }, suno, songOf, file] = [await tx.get("takes"), await readSuno(), await songLinks(), await readSidecar()];
      if (!file.ok) return file;
      const d = draftOf(file.value);
      const p = plan(buildSongTrees({ takes, clips: suno.clips, songOf, file: file.value }), d, at);
      if (!p.ok) return p;
      await writeSidecar(d);
      return p;
    });
  } catch (e) {
    return soundFailure(e);
  }
  if (!landed.ok) return landed;
  const { value, event } = landed.value;
  const ev = store.tx((t) => appendOnce(t, { actor: ctx.actor ?? OPERATOR, type: event.type, subject: event.subject, lane: "audio", key: eventKey(opId), data: event.data }));
  if (!ev.ok) return err(ev.error.code, `the song trees took the change, the ledger did not: ${ev.error.message} - retry it to record it`);
  return ok(value);
}

const nameOf = (b: Built, k: TrackKey): string => `"${b.read.tracks[k]?.title ?? k}"`;
const songTitle = (b: Built, id: string): string => `"${b.songById.get(id)?.title ?? id}"`;
const isRoot = (b: Built, k: TrackKey): boolean => {
  const own = b.songOfKey.get(k);
  return own !== undefined && b.songById.get(own)?.root === k;
};

/** The song a person named, as the read now calls it: a derived id stays itself, or names the stored tree its root now roots. */
function songNamed(b: Built, id: string): string | undefined {
  if (b.songById.has(id)) return id;
  if (!id.startsWith(DERIVED)) return undefined;
  const root = id.slice(DERIVED.length) as TrackKey;
  return isRoot(b, root) ? b.songOfKey.get(root) : undefined;
}

/** Record a song as a sidecar tree when it is still derived (its root a member with parent null); its stored id. */
function stored(b: Built, d: Draft, song: string, seed: string, at: string): string {
  if (!song.startsWith(DERIVED)) return song;
  const s = b.songById.get(song)!;
  const id = treeIdOf(seed);
  if (!d.trees.some((t) => t.id === id)) d.trees.push({ id, title: titleOf(s.title, s.root), createdAt: at });
  d.members[s.root] = { tree: id, parent: null, how: null, at };
  d.loose = d.loose.filter((k) => k !== s.root);
  return id;
}

/** A leaving track's children move up to its parent - recorded, so the move outlives their stored links. */
function rehome(b: Built, d: Draft, key: TrackKey, tree: string, at: string): void {
  const up = b.parentOf.get(key)!;
  for (const c of b.childrenOf.get(key) ?? []) d.members[c] = { tree, parent: up.parent, how: b.parentOf.get(c)!.how, at };
}

function descendants(b: Built, key: TrackKey): TrackKey[] {
  const out: TrackKey[] = [];
  for (let at = [...(b.childrenOf.get(key) ?? [])]; at.length > 0; ) {
    const k = at.pop()!;
    out.push(k);
    at.push(...(b.childrenOf.get(k) ?? []));
  }
  return out;
}

/** Put `key` under `parent` in `tree` by `how`; returns the tree id it landed in (a derived tree gets a stored id). */
export async function matchTrack(input: MatchInput, ctx: ActCtx = {}): Promise<Result<{ readonly tree: string }>> {
  const p = parseMatchInput(input);
  if (!p.ok) return p;
  const i = p.value;
  return treeAct(
    i.opId,
    (b) => ({ tree: b.songOfKey.get(i.key) ?? i.tree }),
    (b, d, at) => {
      if (b.read.tracks[i.key] === undefined) return err("not-found", `no live music track ${i.key}`);
      if (b.read.tracks[i.parent] === undefined) return err("not-found", `no live music track ${i.parent} to put it under`);
      if (i.key === i.parent) return err("invalid", `${nameOf(b, i.key)} cannot sit under itself`);
      // A loose peer named as `derived:<peer>` (a same-title suggestion): start the song rooted at the peer.
      const peer = i.tree.startsWith(DERIVED) ? (i.tree.slice(DERIVED.length) as TrackKey) : null;
      if (peer !== null && peer === i.parent && !b.songOfKey.has(peer)) {
        if (b.songOfKey.has(i.key)) return err("refused", `${nameOf(b, i.key)} is already in a song; send it back first`);
        const tree = treeIdOf(`${i.opId}/peer`);
        d.trees.push({ id: tree, title: titleOf(b.read.tracks[peer]!.title, peer), createdAt: at });
        d.members[peer] = { tree, parent: null, how: null, at };
        d.members[i.key] = { tree, parent: peer, how: i.how, at };
        d.loose = d.loose.filter((k) => k !== i.key && k !== peer);
        return ok({ value: { tree }, event: { type: "song.tree.matched", subject: { kind: "track", id: i.key }, data: { key: i.key, tree, parent: peer, how: i.how, started: true } } });
      }
      const target = songNamed(b, i.tree);
      if (target === undefined) return err("not-found", `no song ${i.tree}`);
      if (b.songOfKey.get(i.parent) !== target) return err("refused", `${nameOf(b, i.parent)} is not in ${songTitle(b, target)}`);
      if (isRoot(b, i.key)) return err("refused", `${nameOf(b, i.key)} roots ${songTitle(b, b.songOfKey.get(i.key)!)}; a song's root does not move`);
      for (let up = b.parentOf.get(i.parent); up !== undefined; up = b.parentOf.get(up.parent)) {
        if (up.parent === i.key) return err("refused", `${nameOf(b, i.parent)} sits under ${nameOf(b, i.key)}; it cannot become its parent`);
      }
      const tree = stored(b, d, target, i.opId, at);
      for (const k of descendants(b, i.key)) {
        const m = d.members[k];
        if (m !== undefined) d.members[k] = { ...m, tree };
      }
      d.members[i.key] = { tree, parent: i.parent, how: i.how, at };
      d.loose = d.loose.filter((k) => k !== i.key);
      return ok({ value: { tree }, event: { type: "song.tree.matched", subject: { kind: "track", id: i.key }, data: { key: i.key, tree, parent: i.parent, how: i.how } } });
    },
    ctx,
  );
}

/** Start a new tree rooted at `key` (moving it out of any tree it was in; its children move up to its parent there). */
export async function newSongTree(input: NewTreeInput, ctx: ActCtx = {}): Promise<Result<{ readonly tree: string }>> {
  const p = parseNewTreeInput(input);
  if (!p.ok) return p;
  const i = p.value;
  const id = treeIdOf(i.opId);
  return treeAct(
    i.opId,
    () => ({ tree: id }),
    (b, d, at) => {
      const track = b.read.tracks[i.key];
      if (track === undefined) return err("not-found", `no live music track ${i.key}`);
      const own = b.songOfKey.get(i.key);
      if (own !== undefined && !own.startsWith(DERIVED) && isRoot(b, i.key)) return err("refused", `${nameOf(b, i.key)} already roots ${songTitle(b, own)}`);
      // A derived song's root starting a tree stores that song, its linked members with it.
      if (own !== undefined && !isRoot(b, i.key)) rehome(b, d, i.key, stored(b, d, own, `${i.opId}/from`, at), at);
      d.trees.push({ id, title: titleOf(i.title ?? (own !== undefined && isRoot(b, i.key) ? b.songById.get(own)!.title : track.title), i.key), createdAt: at });
      d.members[i.key] = { tree: id, parent: null, how: null, at };
      d.loose = d.loose.filter((k) => k !== i.key);
      return ok({ value: { tree: id }, event: { type: "song.tree.created", subject: { kind: "song-tree", id }, data: { tree: id, root: i.key } } });
    },
    ctx,
  );
}

/** Send a non-root member back to loose; its children move up to its parent. */
export async function unmatchTrack(input: UnmatchInput, ctx: ActCtx = {}): Promise<Result<{ readonly key: TrackKey }>> {
  const p = parseUnmatchInput(input);
  if (!p.ok) return p;
  const i = p.value;
  return treeAct(
    i.opId,
    () => ({ key: i.key }),
    (b, d, at) => {
      if (b.read.tracks[i.key] === undefined) return err("not-found", `no live music track ${i.key}`);
      const own = b.songOfKey.get(i.key);
      if (own === undefined) return err("refused", `${nameOf(b, i.key)} is in no song`);
      if (isRoot(b, i.key)) return err("refused", `${nameOf(b, i.key)} roots ${songTitle(b, own)}; a song's root is not sent back`);
      if ((b.childrenOf.get(i.key) ?? []).length > 0) rehome(b, d, i.key, stored(b, d, own, i.opId, at), at);
      delete d.members[i.key];
      if (b.linkOf.has(i.key) && !d.loose.includes(i.key)) d.loose.push(i.key);
      return ok({ value: { key: i.key }, event: { type: "song.tree.unmatched", subject: { kind: "track", id: i.key }, data: { key: i.key } } });
    },
    ctx,
  );
}

/* ── scoring ──────────────────────────────────────────────────────────────── */

/** Score a track's dimensions; returns the ratings as stored after the merge. */
export async function scoreTrack(input: ScoreTrackInput, ctx: ActCtx = {}): Promise<Result<{ readonly ratings: Readonly<Record<string, number | null>> }>> {
  const p = parseScoreTrackInput(input);
  if (!p.ok) return p;
  const i = p.value;
  if (FIXTURE_MODE) return err("refused", "the fixture studio keeps its scores in memory; the sound store is not written");
  const k = kernel();
  if (!k.ok) return k;
  const store = k.value.store;
  const actor = ctx.actor ?? OPERATOR;
  const b = await built();
  if (!b.ok) return b;
  const track = b.value.read.tracks[i.key];
  if (track === undefined) return err("not-found", `no live music track ${i.key}`);
  const ratings = { ...i.ratings };
  if (track.ref.store === "take") {
    const r = await rateTake(store, { id: track.ref.id, ratings, opId: i.opId }, actor, ctx.now ?? new Date());
    return r.ok ? ok({ ratings: { ...r.value.take.ratings } }) : r;
  }
  const checked = checkRatings({ kind: "music", loop: null }, ratings);
  if (!checked.ok) return err("invalid", checked.error);
  const clipId = track.ref.id;
  let landed: Result<{ readonly title: string; readonly ratings: Readonly<Record<string, number | null>> }>;
  try {
    landed = await withStore(async () => {
      const f = await readSuno();
      const c = f.clips.find((x) => x.id === clipId);
      if (c === undefined || isArchived(c)) return err("not-found", `no live Suno clip ${clipId}`);
      if (c.verdict !== "keep") return err("refused", `"${c.title}" is not kept; keep it on the Board first`);
      applyClipPatch(c, { ratings: checked.ratings });
      await writeJsonAtomic(sunoFile(), f);
      return ok({ title: c.title, ratings: { ...(c.ratings ?? {}) } });
    });
  } catch (e) {
    return soundFailure(e);
  }
  if (!landed.ok) return landed;
  const done = landed.value;
  const mean = rubricMean("music", done.ratings);
  const ev = store.tx((t) =>
    appendOnce(t, { actor, type: "clip.rated", subject: { kind: "clip", id: clipId }, lane: "audio", key: eventKey(i.opId), data: { clipId, title: done.title, ratings, mean } }),
  );
  if (!ev.ok) return err(ev.error.code, `the store took the score, the ledger did not: ${ev.error.message} - retry it to record it`);
  return ok({ ratings: done.ratings });
}
