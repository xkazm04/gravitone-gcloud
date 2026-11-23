// THE SUNO BACKFILL — server-only. Songs the operator made and liked on suno.com
// before this studio existed enter the pipeline as having passed Song idea,
// Generation and Take picked, and stand waiting at Mastering (spark
// suno-backfill, 2026-11-21).
//
// WHERE A SONG LANDS: a SunoClip in suno.json (origin "library"), verdict
// "keep" (= take picked), its house genre as the clip's `lane` on the "genre"
// axis (the axis the Library's sound feed already reads, lib/library/feeds/sound.ts),
// the distributor's `releaseGenre`, sub-genre `tags`, and Suno's own `brief`.
// The house genre is finer than the release list on purpose (operator,
// 2026-11-21: "trip-hop should be trip-hop"; Alternative / Electronic are too
// coarse to steer a genre change by). No audio bytes, no receipt: the mp3
// is pulled through the priced pull (./pull.ts) when the song is mastered.
//
// THE INPUT IS A REVIEWED MANIFEST, never Suno itself: an agent session pages
// the operator's liked songs through the Suno MCP, proposes a genre per song,
// the operator corrects it, and pipeline/suno-backfill.mts files the result.
// The manifest is parsed here, at the one door, and refused whole on any bad row.
//
// IDEMPOTENT BY SONG ID against every clip in suno.json: a song the queue
// rendered or the library import already brought in is UPDATED (kept, genred,
// briefed), never added twice; a re-run of the same manifest changes nothing.
// An operator's own "drop" on a clip is never overturned.
//
// WAITING AT MASTERING is derived, not stored: a kept clip is waiting until a
// take pulled from it has a child take at stage "remaster" (lib/audio/masterTrial.ts
// adoptMaster files one).

import { z } from "zod";

import { GENRES } from "@gt/domain/release";
import type { SongAwaitingMaster, SongsAwaitingMaster, SunoClip } from "@/lib/suno/types";

import { isArchived } from "../archive";
import { readTakes } from "../store";
import { pulledTakesBySunoClip } from "./facts";
import { mintSunoId, readSuno, withSuno, type SunoFile } from "./store";

const text = (max: number) => z.string().trim().max(max);

const songSchema = z.strictObject({
  songId: z.string().uuid(),
  title: text(200).min(1),
  /** Suno's created_at, ISO. */
  createdAt: z.string().datetime({ offset: true }),
  durationS: z.number().nonnegative().nullable(),
  model: text(40).min(1),
  style: text(4000),
  description: text(4000).nullable().optional(),
  lyrics: text(20000).nullable().optional(),
  negativeStyle: text(1000).nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
  /** The house genre the canvas groups by ("Trip-Hop", "Neurofunk") - finer than the release list,
   *  and free text: the catalogue's taxonomy moves faster than a code enum should. */
  genre: text(40).min(1),
  /** The release genre a distributor takes, from the 23-item list. */
  releaseGenre: z.enum(GENRES),
  tags: z.array(text(60).min(1)).max(12).default([]),
});

export const backfillManifestSchema = z.strictObject({
  version: z.literal(1),
  songs: z.array(songSchema).max(2000),
});

export type BackfillManifest = z.output<typeof backfillManifestSchema>;
export type BackfillSong = BackfillManifest["songs"][number];

export interface BackfillPlan {
  add: string[];
  update: string[];
  unchanged: string[];
  /** Songs the operator dropped on this studio's gate: left as they are. */
  dropped: string[];
}

/** The manifest, or the door's sentence naming the first row it refused. */
export function parseBackfillManifest(raw: unknown): { ok: true; value: BackfillManifest } | { ok: false; error: string } {
  const r = backfillManifestSchema.safeParse(raw);
  if (r.success) {
    const seen = new Set<string>();
    for (const s of r.data.songs) {
      if (seen.has(s.songId)) return { ok: false, error: `song ${s.songId} ("${s.title}") is listed twice` };
      seen.add(s.songId);
    }
    return { ok: true, value: r.data };
  }
  const i = r.error.issues[0]!;
  return { ok: false, error: `manifest ${i.path.join(".") || "(root)"}: ${i.message}` };
}

const nonEmpty = (v: string | null | undefined): string | undefined => (v && v.trim() ? v.trim() : undefined);

/** What a manifest row asks a clip to hold, on top of what the clip already is. */
function wanted(s: BackfillSong, prior: SunoClip | undefined): SunoClip {
  const lyrics = nonEmpty(s.lyrics);
  const exclude = nonEmpty(s.negativeStyle);
  const brief = nonEmpty(s.description);
  const base: SunoClip = prior ?? {
    id: mintSunoId("sc"),
    origin: "library",
    jobId: null,
    songId: s.songId,
    url: `https://suno.com/song/${s.songId}`,
    audioUrl: null,
    imageUrl: s.imageUrl ?? null,
    title: s.title,
    durationS: s.durationS,
    model: s.model,
    createdAt: Date.parse(s.createdAt),
    verdict: null,
  };
  const out: SunoClip = {
    ...base,
    verdict: "keep",
    // A queue clip keeps the fields its job rendered; a library clip takes Suno's.
    prompt: base.prompt ?? { title: s.title, style: s.style, ...(lyrics ? { lyrics } : {}), ...(exclude ? { exclude } : {}) },
    lane: { axis: "genre", value: s.genre },
    releaseGenre: s.releaseGenre,
  };
  if (brief) out.brief = brief;
  else delete out.brief;
  if (s.tags.length > 0) out.tags = [...s.tags];
  else delete out.tags;
  return out;
}

const same = (a: SunoClip, b: SunoClip): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Apply (or, with `dry`, only plan) the manifest against suno.json. */
function merge(f: SunoFile, m: BackfillManifest): BackfillPlan {
  const plan: BackfillPlan = { add: [], update: [], unchanged: [], dropped: [] };
  const bySong = new Map(f.clips.map((c, i) => [c.songId, i] as const));
  // Oldest first, so a new clip lands in suno.json in the order the songs were made.
  const rows = [...m.songs].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  for (const s of rows) {
    const at = bySong.get(s.songId);
    const prior = at === undefined ? undefined : f.clips[at];
    if (prior?.verdict === "drop") {
      plan.dropped.push(s.title);
      continue;
    }
    const next = wanted(s, prior);
    if (prior === undefined) {
      f.clips.push(next);
      bySong.set(s.songId, f.clips.length - 1);
      plan.add.push(s.title);
    } else if (same(prior, next)) plan.unchanged.push(s.title);
    else {
      f.clips[at!] = next;
      plan.update.push(s.title);
    }
  }
  return plan;
}

/** What filing the manifest would do, from an unlocked read; writes nothing. */
export async function planBackfill(m: BackfillManifest): Promise<BackfillPlan> {
  const f = await readSuno();
  return merge(structuredClone(f), m);
}

/** File the manifest under the sound store's lock. */
export function applyBackfill(m: BackfillManifest): Promise<BackfillPlan> {
  return withSuno((f) => merge(f, m));
}

const rowOf = (c: SunoClip, takeId: string | null): SongAwaitingMaster => ({
  clipId: c.id,
  songId: c.songId,
  title: c.title,
  url: c.url,
  imageUrl: c.imageUrl,
  durationS: c.durationS,
  model: c.model,
  createdAt: c.createdAt,
  style: c.prompt?.style ?? "",
  ...(c.releaseGenre ? { releaseGenre: c.releaseGenre } : {}),
  ...(c.brief ? { brief: c.brief } : {}),
  ...(c.tags && c.tags.length > 0 ? { tags: [...c.tags] } : {}),
  takeId,
});

/** Every kept Suno song not yet mastered, grouped by its genre lane, newest first in each group. */
export async function songsAwaitingMaster(): Promise<SongsAwaitingMaster> {
  const [f, pulled, takes] = await Promise.all([readSuno(), pulledTakesBySunoClip(), readTakes()]);
  // Mastered: a child the audio-master job filed (origin "master", whatever stage it holds now - a release's keepTake
  // moves it to "finalized"), or a version filed by hand at the remaster stage (lib/audio/masterTrial.ts adoptMaster).
  // An archived master counts too: the person heard it and kept the original, so the song is decided, not waiting.
  const mastered = new Set(takes.takes.filter((t) => t.parentId !== null && (t.origin === "master" || t.stage === "remaster")).map((t) => t.parentId!));
  const byGenre = new Map<string, SongAwaitingMaster[]>();
  const ungenred: SongAwaitingMaster[] = [];
  const kept = f.clips.filter((c) => c.verdict === "keep" && !isArchived(c)).sort((a, b) => b.createdAt - a.createdAt);
  for (const c of kept) {
    const takeId = pulled.get(c.songId) ?? null;
    if (takeId !== null && mastered.has(takeId)) continue;
    const row = rowOf(c, takeId);
    if (c.lane?.axis === "genre") {
      const list = byGenre.get(c.lane.value) ?? [];
      list.push(row);
      byGenre.set(c.lane.value, list);
    } else ungenred.push(row);
  }
  const groups = [...byGenre.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([genre, songs]) => ({ genre, songs }));
  return { groups, ungenred, total: groups.reduce((n, g) => n + g.songs.length, 0) + ungenred.length };
}
