import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { COVER_RIGHTS, COVER_SECTION_MAX_S, COVER_SECTION_MIN_S, COVER_STYLE_MAX, type CoverRecord, type CoverRights } from "@gt/domain/cover";
import { err, errorMessage, ok, type Result } from "@gt/domain/errors";

import { BIN_REMEDY, binsFrom, realSpawn, YTDLP_JS, type Spawn } from "../../foundry/scout/ingest.ts";
import { exportMp3 } from "./cut.ts";
import { canonicalYouTubeUrl, fetchYouTubeAudio, linkDepsFrom, ytdlpCookieArgs, type LinkAudio } from "./link/youtube.ts";
import { coverFileAbs, createCover, readCover } from "./store.ts";

// A YOUTUBE PLAYLIST, MIRRORED (spark playlist-mirror, 2026-12-04). The cover route (docs/audio-cover.md) takes one
// song; this walks a playlist through it, one cover record and one `job:cover:<id>` per track, and copies each take
// out of the cover store as a 320 kbps mp3 into a folder the operator names. pipeline/cover-playlist.mts is the CLI,
// .claude/skills/cover-playlist the skill.
//
//   <out>/cover-playlist.json     the manifest: the list, the declared rights, one row per track
//   <out>/<nn> <title>/source.mp3 the downloaded song
//   <out>/<nn> <title>/take-<n>.mp3
//
// The STYLE is the operator's, per track, written into the manifest between `plan` and `run`: stage 1 showed listener
// models put the wrong genre on a song every figure agreed with, and the operator heard it in one listen. A track
// with no style is skipped, never guessed. The section is the whole song when it fits YuE2's 360 s, else its first
// 360 s; a row's own startS/endS wins. Rights are declared once for the list with no default, and warn, never block.
//
// This module downloads and launches; the drive (the kernel lease on gpu.local) and the exit codes are the CLI's.

export const MANIFEST = "cover-playlist.json";

export type PlaylistTrack = {
  readonly n: number;
  readonly videoId: string;
  readonly title: string;
  /** yt-dlp's flat listing; absent when the listing gave none (a private or removed entry). */
  readonly durationS?: number;
  /** The operator's. Empty: the track is skipped. */
  readonly style: string;
  readonly lyrics: string;
  readonly startS?: number;
  readonly endS?: number;
  readonly coverId?: string;
  /** The take numbers copied out as mp3. */
  readonly exported?: readonly number[];
  /** The last refusal or failure, verbatim. */
  readonly error?: string;
};

export type PlaylistManifest = {
  readonly url: string;
  readonly listId: string;
  readonly rights: CoverRights;
  readonly holder?: string;
  readonly listedAt: string;
  readonly tracks: readonly PlaylistTrack[];
};

/** The `list=` id of a youtube.com / music.youtube.com playlist or watch link. */
export function parsePlaylistUrl(raw: string): Result<{ readonly listId: string; readonly url: string }> {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return err("invalid", `not a link: ${raw.slice(0, 80)}`);
  }
  if (u.protocol !== "https:") return err("invalid", "a playlist link is https");
  if (!/^((www|m|music)\.)?youtube\.com$/.test(u.hostname)) return err("invalid", `${u.hostname} is not youtube.com`);
  const list = u.searchParams.get("list") ?? "";
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(list)) return err("invalid", "the link names no playlist (list=)");
  return ok({ listId: list, url: `https://www.youtube.com/playlist?list=${list}` });
}

export const isRights = (s: string): s is CoverRights => (COVER_RIGHTS as readonly string[]).includes(s);

/** `<nn> <title>`, safe as a Windows folder name. */
export function trackFolder(t: Pick<PlaylistTrack, "n" | "title">): string {
  const clean = t.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 80);
  return `${String(t.n).padStart(2, "0")} ${clean || "track"}`;
}

/** The flat listing, one row per entry: id, duration, title. Nothing is downloaded. */
export async function listPlaylist(url: string, o: { readonly spawn?: Spawn; readonly ytdlp?: string; readonly cookies?: readonly string[] } = {}): Promise<Result<readonly Omit<PlaylistTrack, "style" | "lyrics">[]>> {
  const spawn = o.spawn ?? realSpawn;
  const bin = o.ytdlp ?? binsFrom(process.env).ytdlp;
  const r = await spawn(bin, [...(o.cookies ?? ytdlpCookieArgs()), "--no-warnings", "--flat-playlist", ...YTDLP_JS, "--encoding", "utf-8", "--print", "%(id)s\t%(duration)s\t%(title)s", url], { timeoutMs: 180_000, maxBuffer: 8 * 1024 * 1024 });
  if (!r.ok) return err("unavailable", /ENOENT|not recognized/i.test(r.error) ? `yt-dlp: ${r.error} -> ${BIN_REMEDY.ytdlp}` : `yt-dlp: ${r.error}`);
  const rows = r.stdout
    .toString("utf8")
    .split(/\r?\n/)
    .map((l) => l.split("\t"))
    .filter((c) => c.length >= 3 && /^[A-Za-z0-9_-]{11}$/.test(c[0] ?? ""));
  if (rows.length === 0) return err("not-found", "yt-dlp listed no videos in that playlist (private, empty, or the link is wrong)");
  return ok(
    rows.map((c, i) => {
      const d = Number.parseFloat(c[1] ?? "");
      return { n: i + 1, videoId: c[0] as string, title: c.slice(2).join("\t").trim(), ...(Number.isFinite(d) && d > 0 ? { durationS: d } : {}) };
    }),
  );
}

export async function readManifest(out: string): Promise<PlaylistManifest | undefined> {
  try {
    return JSON.parse(await readFile(path.join(out, MANIFEST), "utf8")) as PlaylistManifest;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
}

export async function writeManifest(out: string, m: PlaylistManifest): Promise<void> {
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, MANIFEST), `${JSON.stringify(m, null, 2)}\n`, "utf8");
}

/** A fresh listing folded into the manifest: a known video keeps its style, lyrics, section and cover; a new one
 *  arrives with an empty style; a video gone from the list keeps its row (its takes are on disk). */
export function mergeListing(prev: PlaylistManifest | undefined, base: Omit<PlaylistManifest, "tracks">, listed: readonly Omit<PlaylistTrack, "style" | "lyrics">[]): PlaylistManifest {
  const known = new Map((prev?.tracks ?? []).map((t) => [t.videoId, t]));
  const seen = new Set<string>();
  const tracks: PlaylistTrack[] = listed.map((l) => {
    seen.add(l.videoId);
    const k = known.get(l.videoId);
    return k === undefined ? { ...l, style: "", lyrics: "" } : { ...k, title: l.title, ...(l.durationS === undefined ? {} : { durationS: l.durationS }) };
  });
  let n = tracks.length;
  for (const t of prev?.tracks ?? []) if (!seen.has(t.videoId)) tracks.push({ ...t, n: ++n });
  return { ...base, tracks };
}

/** One video appended to a manifest as the next row (the `add` verb); a video the manifest holds is refused. */
export function addTrack(m: PlaylistManifest, listed: Omit<PlaylistTrack, "n" | "style" | "lyrics">, style = ""): Result<PlaylistManifest> {
  const had = m.tracks.find((t) => t.videoId === listed.videoId);
  if (had !== undefined) return err("conflict", `${listed.videoId} is row ${had.n} already (${had.title})`);
  const n = Math.max(0, ...m.tracks.map((t) => t.n)) + 1;
  return ok({ ...m, tracks: [...m.tracks, { ...listed, n, style, lyrics: "" }] });
}

/** Where a song longer than YuE2's 360 s is cut when its row names no section. */
export const LONG_SONG_CUT_S = COVER_SECTION_MAX_S - 5;

/** The section a track renders: its own, else the whole song up to 360 s. */
export function sectionOf(t: PlaylistTrack, durationS: number): Result<{ readonly startS: number; readonly endS: number }> {
  const startS = t.startS ?? 0;
  // A song cut short ends 5 s under the ceiling: SheetSage2 refused a note the cut split at exactly 360.00 s
  // ("note pitch=74 at 359.93-360.00 cannot be represented on the decoded subbeat grid", 2026-12-05).
  const endS = t.endS ?? (durationS - startS <= COVER_SECTION_MAX_S ? durationS : startS + LONG_SONG_CUT_S);
  if (startS < 0 || endS > durationS + 0.01 || endS - startS < COVER_SECTION_MIN_S || endS - startS > COVER_SECTION_MAX_S) {
    return err("invalid", `section ${startS}-${endS} s does not fit a ${Math.round(durationS)} s song (${COVER_SECTION_MIN_S}-${COVER_SECTION_MAX_S} s long)`);
  }
  return ok({ startS, endS: Math.min(endS, durationS) });
}

/** Why a row is not ready to run; nothing when it is. */
export function notReady(t: PlaylistTrack): string | undefined {
  if (t.style.trim() === "") return "no style";
  if (t.style.length > COVER_STYLE_MAX) return `style over ${COVER_STYLE_MAX} characters`;
  return undefined;
}

/** The track's cover: the one the manifest names, else a new one from the downloaded song (written to source.mp3). */
export async function coverFor(out: string, m: PlaylistManifest, t: PlaylistTrack, o: { readonly fetchAudio?: (url: string) => Promise<Result<LinkAudio>> } = {}): Promise<Result<CoverRecord>> {
  if (t.coverId !== undefined) {
    const c = await readCover(t.coverId);
    if (c !== undefined) return ok(c);
  }
  const url = canonicalYouTubeUrl(t.videoId);
  const audio = await (o.fetchAudio ?? ((u: string) => fetchYouTubeAudio(u, linkDepsFrom())))(url);
  if (!audio.ok) return audio;
  const dir = path.join(out, trackFolder(t));
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "source.mp3"), audio.value.bytes);
  try {
    const c = await createCover({
      title: t.title.slice(0, 120),
      rights: m.rights,
      ...(m.holder === undefined ? {} : { holder: m.holder }),
      note: `playlist ${m.listId} #${t.n}`,
      source: { bytes: audio.value.bytes, mime: audio.value.mime, name: audio.value.name, durationS: audio.value.durationS, url },
    });
    return ok(c);
  } catch (e) {
    return err("internal", errorMessage(e));
  }
}

/** Every finished take of the track's cover as `take-<n>.mp3`; the numbers written. */
export async function exportTakes(out: string, t: PlaylistTrack, c: CoverRecord): Promise<Result<readonly number[]>> {
  const dir = path.join(out, trackFolder(t));
  await mkdir(dir, { recursive: true });
  const done: number[] = [];
  for (const k of c.takes) {
    if (k.state !== "done" || k.file === undefined) continue;
    const r = await exportMp3(coverFileAbs(c.id, k.file), path.join(dir, `take-${k.n}.mp3`));
    if (!r.ok) return r;
    done.push(k.n);
  }
  return ok(done);
}
