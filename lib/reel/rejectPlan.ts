// WHAT A REJECTED REEL KEEPS AND WHAT IT LOSES - the rules as data and pure functions (the owner's rule of 2026-11-22:
// "If I delete the item from canvas in UI ... keep prompts as rejected path, delete media files to free disk"). No fs
// here: lib/reel/reject.ts walks the folder, asks `planReject`, deletes and records what it took.
//
// KEPT, the reel's "prompts": reel.json (the idea, the bed's Suno prompt), verdicts.json and its log, recipe.json and
// RECIPE.md, NOTES.md, the table and the continuity it measured, every page and its code, the data the pages read, the
// briefs, publish.json, the older pipeline's inputs and plans. Everything that is not a picture, a film or a sound.
//
// DELETED, at once: every media file by extension (video, still, audio) wherever it sits, and whole the folders that
// are nothing but work product - film/stills/ and film/thumbs/ (pictures), review/ (proof frames), sound/ (bed
// sources) and _ws/ (seat workspaces: their inputs are copies of what the reel keeps). Plus the reel's copies in the
// exports root and their sidecars (the Calendar's), named `reel-<slug>-<face>[...]`.
//
// The record goes in the item (registry review-iteration-loops/gate-record-outlives-the-media): one `rejected` row per
// deleted file, one per whole folder, spelled as the retention sweep spells them (film-relative under film/,
// `reel:<path>` elsewhere in the folder, `exports:<name>`), so a later sweep finds them recorded and adds nothing.

import type { FilmStage } from "./film.ts";
import type { ArchivedFile, ReelState } from "./types.ts";

/** Folders a reject deletes whole, reel-relative. */
export const REJECT_DIRS: readonly string[] = ["_ws", "review", "sound", "film/stills", "film/thumbs"];

/** Media by extension: a picture, a film or a sound. Anything else is kept. */
export const MEDIA_EXT: ReadonlySet<string> = new Set([".mp4", ".webm", ".mov", ".mkv", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".wav", ".m4a", ".mp3", ".aac", ".flac", ".ogg", ".opus"]);

/** One file in the reel's folder, reel-relative with `/` separators. */
export type ReelFile = { readonly rel: string; readonly bytes: number };

/** What the reject deletes: `rel` reel-relative (a folder ends in `/`), `file` its record name. */
export type RejectTarget = { readonly rel: string; readonly file: string; readonly bytes: number };

const extOf = (rel: string): string => {
  const base = rel.slice(rel.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot <= 0 ? "" : base.slice(dot).toLowerCase();
};

/** The whole folder `rel` falls in, or undefined. */
export const rejectDirOf = (rel: string): string | undefined => REJECT_DIRS.find((d) => rel === d || rel.startsWith(`${d}/`));

/** True when a reject deletes this file (it is media, or it sits in a folder deleted whole). */
export const rejectDeletes = (rel: string): boolean => rejectDirOf(rel) !== undefined || MEDIA_EXT.has(extOf(rel));

/** The record name of a reel-relative path: film-relative under film/ when the reel has a film, else `reel:<path>`. */
export const archivedNameOf = (rel: string, hasFilm: boolean): string => (hasFilm && rel.startsWith("film/") ? rel.slice("film/".length) : `reel:${rel}`);

/** The reject's deletions over a folder's files: whole folders once (their bytes summed), media files one by one. */
export function planReject(files: readonly ReelFile[], hasFilm: boolean): { readonly targets: RejectTarget[]; readonly kept: string[] } {
  const dirs = new Map<string, number>();
  const targets: RejectTarget[] = [];
  const kept: string[] = [];
  for (const f of [...files].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))) {
    const dir = rejectDirOf(f.rel);
    if (dir !== undefined) dirs.set(dir, (dirs.get(dir) ?? 0) + f.bytes);
    else if (MEDIA_EXT.has(extOf(f.rel))) targets.push({ rel: f.rel, file: archivedNameOf(f.rel, hasFilm), bytes: f.bytes });
    else kept.push(f.rel);
  }
  for (const [dir, bytes] of dirs) targets.push({ rel: `${dir}/`, file: archivedNameOf(`${dir}/`, hasFilm), bytes });
  return { targets, kept };
}

const REEL_EXPORT = /^(reel-[A-Za-z0-9_-]+?)(?:\.partial)?\.(mp4|json)$/;

/** The reel an export id belongs to: the longest slug whose `reel-<slug>-<face>` prefixes it. */
export function slugOfExport(exportId: string, slugs: readonly string[]): string | undefined {
  const hits = slugs.filter((s) => exportId === `reel-${s}-desktop` || exportId === `reel-${s}-phone` || exportId.startsWith(`reel-${s}-desktop-`) || exportId.startsWith(`reel-${s}-phone-`));
  return hits.sort((a, b) => b.length - a.length)[0];
}

/** The exports root's names that are this reel's copies (mp4, sidecar, a staged partial). */
export function exportsOfReel(names: readonly string[], slug: string, slugs: readonly string[]): string[] {
  return names.filter((n) => {
    const id = REEL_EXPORT.exec(n)?.[1];
    return id !== undefined && slugOfExport(id, slugs) === slug;
  }).sort();
}

/** One slot that names one of the reel's exports. */
export type ReelSlot = { readonly id: string; readonly state: string };

/** What becomes of a slot: cancelled now, left (published, cancelled), or blocking (going out right now). */
export function slotFate(s: ReelSlot): "cancel" | "leave" | "block" {
  if (s.state === "publishing") return "block";
  return s.state === "scheduled" || s.state === "missed" || s.state === "failed" ? "cancel" : "leave";
}

/** How the reject is recorded: the film stop's drop (a film whose stop is open for these bytes), the reel's own mark,
 *  or nothing because the reel already left the walk. `held` is the film stop's verdict on the current bytes. */
export function rejectRecordOf(o: { readonly stage: FilmStage; readonly hasSubject: boolean; readonly heldOnSubject: boolean; readonly marked: boolean }): "drop" | "mark" | "already" {
  if (o.stage === "dropped" || o.marked) return "already";
  return o.hasSubject && !o.heldOnSubject ? "drop" : "mark";
}

/** Bytes a reel has freed: every recorded deletion, the film's and the reel-level reject's. */
export const reelFreedBytes = (state: Pick<ReelState, "film" | "rejected">): number =>
  [...(state.film?.archived ?? []), ...(state.rejected?.archived ?? [])].reduce((n, a: ArchivedFile) => n + a.bytes, 0);
