// THE SONG DOORS - server-only (node:fs). The scout canvas's songs (spark song-genre-and-mp3): every kept
// Suno song waiting at Mastering as one flat row, its two genres set in one write, and a local audio file
// attached as its take.
//
// THE ROWS are ./backfill.ts songsAwaitingMaster, flattened: the group's genre rides on the row (null for an
// ungenred clip) and the clip's lyrics with it. The canvas lays the rows on its own genre lanes.
//
// A GENRE EDIT is the clip's lane on the "genre" axis plus its distributor's release genre, one patchClip under
// the sound store's lock. Only a kept clip has a genre on the canvas: anything else is refused, never kept on
// the way past.
//
// AN ATTACHED FILE enters the store through the same step a pulled mp3 does (./measure.ts measureAndFile, as
// ./pull.ts files one): measured before filed, linked to the Suno song by `sunoClipId = songId`, so
// pulledTakesBySunoClip reads it as the song's take and Mastering starts from it instead of the priced pull.
// Reading a path on this machine's disk is a local act: a managed deployment has no such disk and refuses.

import { readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import type { SongAwaitingMaster, SunoClip } from "@/lib/suno/types";

import { canSpawnLocalBinaries, describePosture } from "../../deployment.ts";
import { soundFailure } from "../store.ts";
import { MAX_UPLOAD_BYTES } from "../takes.ts";
import { songsAwaitingMaster } from "./backfill.ts";
import { pulledTakesBySunoClip } from "./facts.ts";
import { measureAndFile } from "./measure.ts";
import { AUDIO_EXT, pulledName } from "./pull.ts";
import { patchClip, readSuno } from "./store.ts";

/** A song as the canvas files it: structurally the canvas contract's CanvasSong (lib does not import app/). */
export type CanvasSongRow = SongAwaitingMaster & { readonly genre: string | null; readonly lyrics?: string };

/** The studio session an attached file is filed under (the backfill's: the song came in through it). */
export const ATTACH_SESSION = "suno-backfill";
export const ATTACH_EXTS: readonly string[] = [".mp3", ".wav", ".flac"];

/** The refusals, one spelling each: the fixture side answers with the same words. */
export const SONG_SENTENCES = {
  notLocal: (posture: string) => `a song's file is read from this machine's disk; ${posture}`,
  badExt: (p: string) => `${path.basename(p)} is not an mp3, wav or flac file`,
  missing: (p: string) => `no file at ${p}`,
  notFile: (p: string) => `${p} is not a file`,
  tooBig: (p: string, bytes: number) => `${path.basename(p)} is ${(bytes / 1024 / 1024).toFixed(1)} MB, over the ${MAX_UPLOAD_BYTES / 1024 / 1024} MB a take holds`,
  attached: (takeId: string) => `already attached: take ${takeId}`,
  notKept: (title: string) => `"${title}" is not a kept song`,
  noClip: (clipId: string) => `no Suno clip ${clipId}`,
  mastered: (title: string) => `"${title}" is already mastered`,
} as const;

/** A leading ~ is the home directory; the rest resolves against the server's working directory. */
export function expandPath(p: string): string {
  const t = p.trim();
  const home = t === "~" || t.startsWith("~/") || t.startsWith("~\\") ? path.join(os.homedir(), t.slice(1)) : t;
  return path.resolve(home);
}

const nonEmpty = (v: string | undefined): string | undefined => (v !== undefined && v.trim() !== "" ? v : undefined);

/** Every kept Suno song waiting at Mastering, flat: genred groups in name order, then the ungenred. */
export async function listSongs(): Promise<CanvasSongRow[]> {
  const [awaiting, f] = await Promise.all([songsAwaitingMaster(), readSuno()]);
  const lyricsOf = new Map(f.clips.map((c) => [c.id, nonEmpty(c.prompt?.lyrics)] as const));
  const row = (s: SongAwaitingMaster, genre: string | null): CanvasSongRow => {
    const lyrics = lyricsOf.get(s.clipId);
    return { ...s, genre, ...(lyrics !== undefined ? { lyrics } : {}) };
  };
  return [...awaiting.groups.flatMap((g) => g.songs.map((s) => row(s, g.genre))), ...awaiting.ungenred.map((s) => row(s, null))];
}

/** The kept clip, and its row while it still waits at Mastering; else the sentence that refuses it. */
async function keptRow(clipId: string): Promise<Result<{ clip: SunoClip; row: CanvasSongRow }>> {
  const f = await readSuno();
  const c = f.clips.find((x) => x.id === clipId);
  if (c === undefined) return err("not-found", SONG_SENTENCES.noClip(clipId));
  if (c.verdict !== "keep") return err("conflict", SONG_SENTENCES.notKept(c.title));
  const row = (await listSongs()).find((r) => r.clipId === clipId);
  if (row === undefined) return err("conflict", SONG_SENTENCES.mastered(c.title));
  return ok({ clip: c, row });
}

/** A song's house genre (its "genre" lane) and its release genre, in one write; answers the row as it now reads. */
export async function setSongGenre(input: { readonly clipId: string; readonly genre: string; readonly releaseGenre: string }): Promise<Result<CanvasSongRow>> {
  try {
    const at = await keptRow(input.clipId);
    if (!at.ok) return at;
    await patchClip(input.clipId, { lane: { axis: "genre", value: input.genre.trim() }, releaseGenre: input.releaseGenre });
    const row = (await listSongs()).find((r) => r.clipId === input.clipId);
    return row === undefined ? err("conflict", SONG_SENTENCES.mastered(at.value.clip.title)) : ok(row);
  } catch (e) {
    return soundFailure(e);
  }
}

/** The file at `p`, checked before a byte is read: on disk, a regular file, an audio extension, under the take cap. */
export async function checkSongFile(p: string): Promise<Result<{ file: string; ext: string }>> {
  const file = expandPath(p);
  const ext = path.extname(file).toLowerCase();
  if (!ATTACH_EXTS.includes(ext)) return err("invalid", SONG_SENTENCES.badExt(file));
  let size: number;
  try {
    const s = await stat(file);
    if (!s.isFile()) return err("invalid", SONG_SENTENCES.notFile(file));
    size = s.size;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return err("not-found", SONG_SENTENCES.missing(file));
    return soundFailure(e);
  }
  if (size > MAX_UPLOAD_BYTES) return err("invalid", SONG_SENTENCES.tooBig(file, size));
  return ok({ file, ext });
}

/** Copy a local mp3 | wav | flac into the sound store as the song's take, measured; answers the row with its takeId. */
export async function attachSongFile(input: { readonly clipId: string; readonly path: string }): Promise<Result<CanvasSongRow>> {
  if (!canSpawnLocalBinaries()) return err("refused", SONG_SENTENCES.notLocal(describePosture()));
  try {
    const checked = await checkSongFile(input.path);
    if (!checked.ok) return checked;
    const at = await keptRow(input.clipId);
    if (!at.ok) return at;
    const { clip } = at.value;
    const linked = at.value.row.takeId ?? (await pulledTakesBySunoClip()).get(clip.songId) ?? null;
    if (linked !== null) return err("conflict", SONG_SENTENCES.attached(linked));
    const bytes = new Uint8Array(await readFile(checked.value.file));
    const { ext } = checked.value;
    const filed = await measureAndFile({ bytes, mime: AUDIO_EXT[ext] ?? "audio/mpeg", name: pulledName(clip.title, clip.songId, ext) }, { session: ATTACH_SESSION, sunoClipId: clip.songId });
    if (!filed.ok) return filed;
    const row = (await listSongs()).find((r) => r.clipId === input.clipId);
    if (row === undefined) return err("conflict", SONG_SENTENCES.mastered(clip.title));
    return ok({ ...row, takeId: row.takeId ?? filed.value.takeId });
  } catch (e) {
    return soundFailure(e);
  }
}
