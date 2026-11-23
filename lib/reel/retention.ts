// WHAT A REEL'S FILM MAY LOSE, AND WHEN - the retention rules as data and pure functions (spark reel-studio,
// the owner's rule of 2026-11-18: "the sizing will be unsustainable", and his caps of 2026-11-22). No fs here:
// lib/reel/archive.ts reads the folder, asks `planRetention`, keeps the recipe, deletes, and records what it took.
//
//   master-14d          film-desktop.mp4 / film-phone.mp4, 14 days after its render, once the film is redone,
//                       released or dropped. Every other stage HOLDS them (the mixes and copies are made from
//                       the masters), and so does any stage this file does not name.
//   master-30d-idle     the same masters 30 days after the render of a film still waiting for its verdict
//                       (review): an undecided film keeps its poster, thumbs, pages and data, never its masters.
//   mix-encoded         mix-<face>.mp4 (master-sized, the bed laid under the picture) once that face's copy is
//                       encoded from it: it is an intermediate, nothing reads it after.
//   cut-3d-published    release-<face>.mp4 and the Calendar's copy (+ its sidecar) in the exports root, 3 days
//                       after that face's slot REALLY published (a dry publication starts no clock).
//   release-30d-unpublished  the same copies of a released face never really published, 30 days after the
//                       release keep.
//   dropped             a dropped film's copies (and their exports) at the next sweep.
//   bed-with-cut        the bed, once both faces' cuts are gone - and only when its Suno prompt is recorded:
//                       a bed without one is REFUSED (kept, and the sweep says so), since the prompt is the
//                       only record of how it was made.
//   stray-with-masters  once both masters are gone: film/stills/, film/still*.png, the reel's review/ and _ws/
//                       (seat workspaces), and sound/ (bed sources, under the bed's prompt guard).
//   export-orphaned     an exports-root reel-*.mp4 (+ .json) whose slots are all missed or cancelled, or which
//                       has no slot a day after it landed (the landing copies before it makes the slot).
//
// Registry: production-pipeline-phasing/asset-vs-disposable-render (masters and copies are disposables once a person
// decided; the decision is the asset) and review-iteration-loops/gate-record-outlives-the-media (record the
// destruction in the item, never remove the item).

import type { FilmStage } from "./film.ts";
import { FILM_FACES, FILM_SPEC, type ArchiveRule, type FilmFace, type FilmRecord } from "./types.ts";

export const MASTER_DAYS = 14;
export const IDLE_DAYS = 30;
export const CUT_DAYS = 3;
export const UNPUBLISHED_DAYS = 30;
/** How long an exports-root reel copy may sit with no slot at all before it is an orphan. */
export const ORPHAN_GRACE_DAYS = 1;
const DAY_MS = 86_400_000;

/** The stages whose masters' 14-day clock runs. Named positively, so a stage added later holds its masters. */
export const MASTER_RUNS: readonly FilmStage[] = ["redo", "released", "dropped"];
/** The stages capped at 30 days: a film waiting for its verdict. */
export const MASTER_IDLE: readonly FilmStage[] = ["review"];
/** The stages in which a master is still needed: neither clock runs. */
export const MASTER_HELD: readonly FilmStage[] = ["idea", "data", "authoring", "rendering", "sound", "release"];

/** One face's publication, as the Calendar recorded it. */
export type FacePublication = { readonly at: string; readonly dry: boolean };

/**
 * A file the sweep should delete now. `file` is film-relative, `reel:<path>` under the reel's folder, or
 * `exports:<name>` in the exports root. A name ending in `/` is a folder.
 */
export type DueFile = { readonly file: string; readonly rule: ArchiveRule; readonly bytes: number; readonly sha?: string; readonly face?: FilmFace };

/** A deletion a rule would make and a guard refuses, with the sentence the sweep prints. */
export type Refusal = { readonly file: string; readonly rule: ArchiveRule; readonly reason: string };

const past = (fromIso: string, days: number, now: Date): boolean => {
  const t = Date.parse(fromIso);
  return Number.isFinite(t) && now.getTime() >= t + days * DAY_MS;
};

/** Every file already archived, by name. */
export const archivedNames = (film: FilmRecord): ReadonlySet<string> => new Set((film.archived ?? []).map((a) => a.file));

/** Which master rule applies at this stage, and after how many days; undefined while the masters are held. */
function masterClock(stage: FilmStage): { readonly rule: ArchiveRule; readonly days: number } | undefined {
  if (MASTER_RUNS.includes(stage)) return { rule: "master-14d", days: MASTER_DAYS };
  if (MASTER_IDLE.includes(stage)) return { rule: "master-30d-idle", days: IDLE_DAYS };
  return undefined;
}

/** When a master's clock ends (ISO), or undefined while it is held or there is no master. */
export function masterDueAt(film: FilmRecord, face: FilmFace, stage: FilmStage): string | undefined {
  const r = film.renders[face];
  const clock = masterClock(stage);
  if (r === undefined || clock === undefined) return undefined;
  return new Date(Date.parse(r.renderedAt) + clock.days * DAY_MS).toISOString();
}

/** The sentence a bed without its prompt is kept with. */
export const NO_PROMPT = "kept: its Suno prompt is not recorded, and the prompt is the only record of how the bed was made";

export type RetentionInput = {
  readonly film: FilmRecord;
  readonly stage: FilmStage;
  readonly now: Date;
  readonly published: (face: FilmFace) => FacePublication | undefined;
  /** The Calendar's copy of that face in the exports root (`<export id>.mp4`), when it has one. */
  readonly exportOf: (face: FilmFace) => string | undefined;
  /** When the release was kept (the release verdict's instant), for the 30-day unpublished cap. */
  readonly releasedAt?: string;
};

/** The copies' rule for one face now, or undefined while they stay. */
function copyRule(o: RetentionInput, face: FilmFace): ArchiveRule | undefined {
  const pub = o.published(face);
  if (pub !== undefined && !pub.dry && past(pub.at, CUT_DAYS, o.now)) return "cut-3d-published";
  if (o.stage === "dropped") return "dropped";
  const never = pub === undefined || pub.dry;
  if (o.stage === "released" && never && o.releasedAt !== undefined && past(o.releasedAt, UNPUBLISHED_DAYS, o.now)) return "release-30d-unpublished";
  return undefined;
}

/**
 * The files due now, and the deletions a guard refuses. `exportOf(face)` names the Calendar's copy of that face, and
 * `published(face)` its real publication, both read by the caller from the kernel.
 */
export function planRetention(o: RetentionInput): { readonly due: DueFile[]; readonly refused: Refusal[] } {
  const { film, stage, now } = o;
  // Candidates, not decisions: a name can come back (a new bed makes a new mix, a re-render a new master), so the
  // caller deletes only what EXISTS and records a missing file once per (name, sha) - see lib/reel/archive.ts.
  const gone = archivedNames(film);
  const due: DueFile[] = [];
  const refused: Refusal[] = [];
  const clock = masterClock(stage);
  for (const face of FILM_FACES) {
    const spec = FILM_SPEC[face];
    const r = film.renders[face];
    if (r !== undefined && clock !== undefined && past(r.renderedAt, clock.days, now)) due.push({ file: r.file, rule: clock.rule, bytes: r.bytes, sha: r.sha, face });
    const copy = film.copies[face];
    // The mix's bytes are not recorded anywhere; the caller stats the file and fills them in.
    if (copy !== undefined) due.push({ file: spec.mix, rule: "mix-encoded", bytes: 0, face });
    const rule = copy === undefined ? undefined : copyRule(o, face);
    if (copy !== undefined && rule !== undefined) {
      due.push({ file: copy.file, rule, bytes: copy.bytes, sha: copy.sha, face });
      const ex = o.exportOf(face);
      // A dropped film may never have landed an export, so its absence is not a loss: bytes 0 records no `foundMissing`.
      if (ex !== undefined) {
        due.push({ file: `exports:${ex}`, rule, bytes: rule === "dropped" ? 0 : copy.bytes, sha: copy.sha, face });
        due.push({ file: `exports:${ex.replace(/\.mp4$/, "")}.json`, rule, bytes: 0, face });
      }
    }
  }
  // The bed goes once BOTH faces' cuts are gone (archived before, or due in this same sweep), with its prompt kept.
  const bed = film.bed;
  const bedTaken = bed !== undefined && (film.archived ?? []).some((a) => a.file === bed.file && a.sha === bed.sha);
  if (bed !== undefined && !bedTaken) {
    const cutGone = (face: FilmFace): boolean => {
      const c = film.copies[face];
      return c !== undefined && (gone.has(c.file) || due.some((d) => d.file === c.file));
    };
    if (FILM_FACES.every(cutGone)) {
      if (bed.prompt === undefined) refused.push({ file: bed.file, rule: "bed-with-cut", reason: NO_PROMPT });
      else due.push({ file: bed.file, rule: "bed-with-cut", bytes: 0, sha: bed.sha });
    }
  }
  return { due, refused };
}

/** The files due now (planRetention without its refusals). */
export const dueFiles = (o: RetentionInput): DueFile[] => planRetention(o).due;

/** True when every rendered master is gone: archived before, or in `deleting` now. */
export function mastersGone(film: FilmRecord, deleting: ReadonlySet<string>): boolean {
  const gone = archivedNames(film);
  const renders = FILM_FACES.map((f) => film.renders[f]).filter((r) => r !== undefined);
  return renders.length > 0 && renders.every((r) => gone.has(r.file) || deleting.has(r.file));
}

/** The working folders and files that go with the masters. `prompted` guards the bed's sources. */
export const STRAY_DIRS: readonly { readonly file: string; readonly prompted?: true }[] = [{ file: "stills/" }, { file: "reel:review/" }, { file: "reel:_ws/" }, { file: "reel:sound/", prompted: true }];
/** Film-root proof stills (`still.png`, `still-1920x1080.png`); `poster.jpg` and `thumbs/` stay. */
export const STRAY_FILE = /^still[^/]*\.png$/i;

/**
 * The strays due now, given what exists (`present`: stray names as STRAY_DIRS spells them, plus film-root files).
 * Nothing goes until both masters are gone; sound/ goes only under a bed whose prompt is recorded.
 */
export function strayPlan(film: FilmRecord, deleting: ReadonlySet<string>, present: readonly string[]): { readonly due: DueFile[]; readonly refused: Refusal[] } {
  if (!mastersGone(film, deleting)) return { due: [], refused: [] };
  const due: DueFile[] = [];
  const refused: Refusal[] = [];
  for (const name of present) {
    const dir = STRAY_DIRS.find((s) => s.file === name);
    if (dir === undefined && !STRAY_FILE.test(name)) continue;
    if (dir?.prompted === true && film.bed?.prompt === undefined) {
      refused.push({ file: name, rule: "stray-with-masters", reason: NO_PROMPT.replace("the bed was made", "the bed's sources were made") });
      continue;
    }
    due.push({ file: name, rule: "stray-with-masters", bytes: 0 });
  }
  return { due, refused };
}

/** One slot that names an exports-root copy, as the Calendar holds it. */
export type ExportSlot = { readonly state: string; readonly dry: boolean; readonly publishedAt?: string };

/**
 * What becomes of an exports-root reel copy that no reel's own rules took this sweep: undefined while a slot still
 * needs it (scheduled, publishing, failed and waiting for a retry, published less than 3 days ago), else the rule.
 */
export function exportFate(slots: readonly ExportSlot[], landedAt: string, now: Date): ArchiveRule | undefined {
  if (slots.length === 0) return past(landedAt, ORPHAN_GRACE_DAYS, now) ? "export-orphaned" : undefined;
  if (slots.some((s) => s.state === "scheduled" || s.state === "publishing" || s.state === "failed")) return undefined;
  const real = slots.filter((s) => s.state === "published" && !s.dry);
  if (real.length > 0) return real.every((s) => s.publishedAt !== undefined && past(s.publishedAt, CUT_DAYS, now)) ? "cut-3d-published" : undefined;
  // Only dry publications: nothing went out, so the copy is a release never really published.
  if (slots.some((s) => s.state === "published")) return past(landedAt, UNPUBLISHED_DAYS, now) ? "release-30d-unpublished" : undefined;
  // Every slot missed or cancelled: nobody will publish this copy.
  return "export-orphaned";
}

/** Bytes the archive has freed, over every recorded deletion. */
export const archivedBytes = (film: FilmRecord | undefined): number => (film?.archived ?? []).reduce((n, a) => n + a.bytes, 0);
