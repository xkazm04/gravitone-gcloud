// A TRACK'S FACTS AND ITS ARCHIVE (spark audio-compose-unify WP3a) - server-only (node:fs). What a person
// records about a finished track (title, style prompt, structure, house genre, release genre) and the archive
// mark that is the studio's Delete: hidden from every desk and list (./archive.ts), files and record kept,
// restorable. Never a verdict: keep / reject stay the Board's, and nothing here writes one.
//
// TWO STORES, ONE TRACK. A track is a take (./types.ts SoundTake) or a Suno clip (lib/suno/types.ts SunoClip).
// A clip and the take(s) pulled from it are one track: linked by the clip's songId, which the take carries as
// its studio facts' `sunoClipId` (./suno/facts.ts pulledTakesBySunoClip - a pull and an attached file) or, for
// a take filed by the older Suno return, as its own `songId`. Archive and restore move the whole group; a facts
// save writes every member, so a fact saved from either side reads the same from both. On a read the record
// the ref names answers first and a partner fills only the keys it lacks.
//
// THE MAPPING. Take: style <-> `prompt` ("" is absent), houseGenre <-> `terms.genre[0]`, releaseGenre,
// structure, title. Clip: style <-> `prompt.style`, houseGenre <-> the "genre" `lane`, releaseGenre,
// structure, title <-> its display `title` (`prompt.title` stays what it was made from). A clip's structure
// falls back to the lyrics box Suno holds for it (`prompt.lyrics`, its sections and words in order) until a
// person records one. sunoUrl: a clip's own `url` (fixed), else the take's recorded link.
//
// ONE LOCK. Every write runs inside the sound store's withStore, which suno.json shares (./suno/store.ts "one
// lock, not two"). The group is judged and the patch held to the door BEFORE the first mutation, so a refusal
// writes nothing; the takes are committed first, then suno.json, with the same tmp+rename.

import { err, ok, type Result } from "@gt/domain/errors";
import { parseTrackFactsPatch, parseTrackRef, releaseGenreOf, type ArchivedTrack, type TrackFacts, type TrackFactsPatch, type TrackRef } from "@gt/domain/track";
import type { SunoClip } from "@/lib/suno/types";

import { isArchived } from "./archive.ts";
import { readTakes, soundFailure, withStore, writeJsonAtomic, type StoreTx } from "./store.ts";
import { pulledTakesBySunoClip } from "./suno/facts.ts";
import { applyClipPatch, readSuno, sunoFile, type ClipPatch, type SunoFile } from "./suno/store.ts";
import { patchTakeTx } from "./takes.ts";
import type { SoundKind, SoundTake, TakeWrite } from "./types.ts";

type Held = { readonly takes: readonly SoundTake[]; readonly clips: readonly SunoClip[]; readonly songOf: ReadonlyMap<string, string> };
/** The records that are one track: the ref's own first. */
type Group = { readonly ref: TrackRef; readonly takes: readonly SoundTake[]; readonly clip: SunoClip | undefined };

/** take id -> the Suno songId it was pulled from, from the studio facts. */
async function songLinks(): Promise<ReadonlyMap<string, string>> {
  const bySong = await pulledTakesBySunoClip();
  return new Map([...bySong].map(([song, take]) => [take, song] as const));
}

const songOfTake = (t: SoundTake, songOf: ReadonlyMap<string, string>): string | null => songOf.get(t.id) ?? (t.provider === "suno" && t.songId ? t.songId : null);

function groupOf(ref: TrackRef, h: Held): Result<Group> {
  if (ref.store === "take") {
    const take = h.takes.find((t) => t.id === ref.id);
    if (take === undefined) return err("not-found", `no take ${ref.id}`);
    const song = songOfTake(take, h.songOf);
    const clip = song === null ? undefined : h.clips.find((c) => c.songId === song);
    const rest = clip === undefined ? [] : h.takes.filter((t) => t.id !== take.id && songOfTake(t, h.songOf) === clip.songId);
    return ok({ ref, takes: [take, ...rest], clip });
  }
  const clip = h.clips.find((c) => c.id === ref.id);
  if (clip === undefined) return err("not-found", `no Suno clip ${ref.id}`);
  return ok({ ref, takes: h.takes.filter((t) => songOfTake(t, h.songOf) === clip.songId), clip });
}

const refsOf = (g: Group): TrackRef[] => [...g.takes.map((t): TrackRef => ({ store: "take", id: t.id })), ...(g.clip === undefined ? [] : [{ store: "clip" as const, id: g.clip.id }])];

/* ── reading ──────────────────────────────────────────────────────────────── */

type Facts = { -readonly [K in keyof TrackFacts]: TrackFacts[K] };

function takeFacts(t: SoundTake): Facts {
  const out: Facts = { title: t.title };
  if (t.prompt.trim() !== "") out.style = t.prompt;
  if (t.structure !== undefined && t.structure !== "") out.structure = t.structure;
  const house = t.terms.genre[0];
  if (house !== undefined && house !== "") out.houseGenre = house;
  const release = releaseGenreOf(t.releaseGenre);
  if (release !== undefined) out.releaseGenre = release;
  if (t.sunoUrl !== undefined && t.sunoUrl !== "") out.sunoUrl = t.sunoUrl;
  return out;
}

function clipFacts(c: SunoClip): Facts {
  const out: Facts = { title: c.title.trim() === "" ? c.songId : c.title };
  const style = c.prompt?.style ?? "";
  if (style.trim() !== "") out.style = style;
  const structure = c.structure !== undefined && c.structure !== "" ? c.structure : (c.prompt?.lyrics ?? "").trim();
  if (structure !== "") out.structure = structure;
  if (c.url !== "") {
    out.sunoUrl = c.url;
    out.sunoUrlFixed = true;
  }
  if (c.lane?.axis === "genre" && c.lane.value !== "") out.houseGenre = c.lane.value;
  const release = releaseGenreOf(c.releaseGenre);
  if (release !== undefined) out.releaseGenre = release;
  return out;
}

/** The ref's own facts, each absent key filled from the rest of its group. */
function factsOf(g: Group): TrackFacts {
  const own = g.ref.store === "take" ? g.takes[0]! : g.clip!;
  const partners: Facts[] = g.ref.store === "take" ? [...(g.clip === undefined ? [] : [clipFacts(g.clip)]), ...g.takes.slice(1).map(takeFacts)] : g.takes.map(takeFacts);
  const out = g.ref.store === "take" ? takeFacts(own as SoundTake) : clipFacts(own as SunoClip);
  for (const p of partners) for (const k of ["style", "structure", "houseGenre", "releaseGenre"] as const) if (out[k] === undefined && p[k] !== undefined) (out as Record<string, unknown>)[k] = p[k];
  // A clip in the group is the song's page on Suno: its url wins over a link recorded on a take.
  if (g.clip !== undefined && g.clip.url !== "") {
    out.sunoUrl = g.clip.url;
    out.sunoUrlFixed = true;
  }
  return out;
}

async function heldNow(): Promise<Held> {
  const [takes, suno, songOf] = await Promise.all([readTakes(), readSuno(), songLinks()]);
  return { takes: takes.takes, clips: suno.clips, songOf };
}

export async function readTrackFacts(refIn: TrackRef): Promise<Result<TrackFacts>> {
  const ref = parseTrackRef(refIn);
  if (!ref.ok) return ref;
  try {
    const g = groupOf(ref.value, await heldNow());
    return g.ok ? ok(factsOf(g.value)) : g;
  } catch (e) {
    return soundFailure(e);
  }
}

/* ── writing ──────────────────────────────────────────────────────────────── */

function takePatchOf(t: SoundTake, p: TrackFactsPatch): TakeWrite {
  const out: TakeWrite = {};
  if (p.title !== undefined) out.title = p.title;
  if (p.style !== undefined) out.prompt = p.style ?? "";
  if (p.structure !== undefined) out.structure = p.structure;
  if (p.releaseGenre !== undefined) out.releaseGenre = p.releaseGenre;
  if (p.sunoUrl !== undefined) out.sunoUrl = p.sunoUrl;
  if (p.houseGenre !== undefined) {
    const rest = t.terms.genre.slice(1);
    out.terms = { genre: p.houseGenre === null ? rest : [p.houseGenre, ...rest.filter((g) => g !== p.houseGenre)] };
  }
  return out;
}

function clipPatchOf(c: SunoClip, p: TrackFactsPatch): ClipPatch {
  const out: ClipPatch = {};
  if (p.title !== undefined) out.title = p.title;
  if (p.style !== undefined) out.style = p.style;
  if (p.structure !== undefined) out.structure = p.structure;
  if (p.releaseGenre !== undefined) out.releaseGenre = p.releaseGenre;
  // A clearing house genre clears only a genre lane: a lane on another axis is not a genre.
  if (p.houseGenre !== null && p.houseGenre !== undefined) out.lane = { axis: "genre", value: p.houseGenre };
  else if (p.houseGenre === null && c.lane?.axis === "genre") out.lane = null;
  return out;
}

type Writes = { readonly takes: readonly { readonly id: string; readonly patch: TakeWrite }[]; readonly clip: ClipPatch | undefined };

/** Judge the group under the lock, then write: the takes committed first, then suno.json. */
async function underLock<T>(ref: TrackRef, plan: (g: Group) => Result<{ readonly writes: Writes; readonly answer: (g: Group) => T }>, now: Date): Promise<Result<T>> {
  try {
    return await withStore(async (tx: StoreTx): Promise<Result<T>> => {
      const store = await tx.get("takes");
      const suno: SunoFile = await readSuno();
      const g = groupOf(ref, { takes: store.takes, clips: suno.clips, songOf: await songLinks() });
      if (!g.ok) return g;
      const p = plan(g.value);
      if (!p.ok) return p;
      for (const w of p.value.writes.takes) await patchTakeTx(tx, w.id, w.patch, now);
      await tx.commit();
      if (p.value.writes.clip !== undefined && g.value.clip !== undefined) {
        const c = suno.clips.find((x) => x.id === g.value.clip!.id)!;
        applyClipPatch(c, p.value.writes.clip);
        await writeJsonAtomic(sunoFile(), suno);
      }
      const after = groupOf(ref, { takes: store.takes, clips: suno.clips, songOf: await songLinks() });
      return after.ok ? ok(p.value.answer(after.value)) : after;
    });
  } catch (e) {
    return soundFailure(e);
  }
}

export async function saveTrackFacts(refIn: TrackRef, patchIn: TrackFactsPatch, now = new Date()): Promise<Result<TrackFacts>> {
  const ref = parseTrackRef(refIn);
  if (!ref.ok) return ref;
  const patch = parseTrackFactsPatch(patchIn);
  if (!patch.ok) return patch;
  const p = patch.value;
  return underLock(
    ref.value,
    (g) => ok({ writes: { takes: g.takes.map((t) => ({ id: t.id, patch: takePatchOf(t, p) })), clip: g.clip === undefined ? undefined : clipPatchOf(g.clip, p) }, answer: factsOf }),
    now,
  );
}

/** Archive the track and every record that is the same track; a second archive keeps the first stamp. */
export async function archiveTrack(refIn: TrackRef, at = new Date()): Promise<Result<{ readonly archivedAt: string; readonly refs: readonly TrackRef[] }>> {
  const ref = parseTrackRef(refIn);
  if (!ref.ok) return ref;
  return underLock(
    ref.value,
    (g) => {
      const stamped = [...g.takes, ...(g.clip === undefined ? [] : [g.clip])].find(isArchived)?.archivedAt;
      const archivedAt = stamped ?? at.toISOString();
      const takes = g.takes.filter((t) => !isArchived(t)).map((t) => ({ id: t.id, patch: { archivedAt } }));
      const clip = g.clip !== undefined && !isArchived(g.clip) ? { archivedAt } : undefined;
      return ok({ writes: { takes, clip }, answer: (after: Group) => ({ archivedAt, refs: refsOf(after) }) });
    },
    at,
  );
}

/** Bring the track and its group back to every desk; restoring a live track changes nothing. */
export async function restoreTrack(refIn: TrackRef, now = new Date()): Promise<Result<{ readonly refs: readonly TrackRef[] }>> {
  const ref = parseTrackRef(refIn);
  if (!ref.ok) return ref;
  return underLock(
    ref.value,
    (g) => {
      const takes = g.takes.filter(isArchived).map((t) => ({ id: t.id, patch: { archivedAt: null } }));
      const clip = g.clip !== undefined && isArchived(g.clip) ? { archivedAt: null } : undefined;
      return ok({ writes: { takes, clip }, answer: (after: Group) => ({ refs: refsOf(after) }) });
    },
    now,
  );
}

/** The take a track plays from: the ref's own take, else the first take pulled from its clip; null when a clip has
 *  none yet (spark audio-compose-unify WP3b - a remake carries it so the agent hears what it remakes). */
export async function trackTakeId(refIn: TrackRef): Promise<Result<string | null>> {
  const ref = parseTrackRef(refIn);
  if (!ref.ok) return ref;
  try {
    const g = groupOf(ref.value, await heldNow());
    return g.ok ? ok(g.value.takes[0]?.id ?? null) : g;
  } catch (e) {
    return soundFailure(e);
  }
}

/** Every house genre a live track carries - a take's first genre term, a clip's "genre" lane - distinct, in name
 *  order: the Edit modal's choices (WP3b). An archived track's genre is not offered. */
export async function listHouseGenres(): Promise<Result<readonly string[]>> {
  try {
    const h = await heldNow();
    const out = new Set<string>();
    for (const t of h.takes) if (!isArchived(t)) {
      const g = takeFacts(t).houseGenre;
      if (g !== undefined) out.add(g);
    }
    for (const c of h.clips) if (!isArchived(c)) {
      const g = clipFacts(c).houseGenre;
      if (g !== undefined) out.add(g);
    }
    return ok([...out].sort((a, b) => a.localeCompare(b)));
  } catch (e) {
    return soundFailure(e);
  }
}

/* ── the archived view ────────────────────────────────────────────────────── */

/** Every archived track, newest first. A take and its clip list once, as the take; a clip is music. */
export async function listArchived(filter: { readonly kind?: SoundKind } = {}): Promise<Result<readonly ArchivedTrack[]>> {
  try {
    const h = await heldNow();
    const out: ArchivedTrack[] = [];
    const listedSongs = new Set<string>();
    for (const t of h.takes) {
      if (!isArchived(t) || (filter.kind !== undefined && t.kind !== filter.kind)) continue;
      out.push({ ref: { store: "take", id: t.id }, title: t.title, archivedAt: t.archivedAt! });
      const song = songOfTake(t, h.songOf);
      if (song !== null) listedSongs.add(song);
    }
    if (filter.kind === undefined || filter.kind === "music")
      for (const c of h.clips) if (isArchived(c) && !listedSongs.has(c.songId)) out.push({ ref: { store: "clip", id: c.id }, title: clipFacts(c).title, archivedAt: c.archivedAt! });
    return ok(out.sort((a, b) => b.archivedAt.localeCompare(a.archivedAt) || a.ref.id.localeCompare(b.ref.id)));
  } catch (e) {
    return soundFailure(e);
  }
}
