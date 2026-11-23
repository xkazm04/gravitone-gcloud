// THE RETENTION SWEEP (spark reel-studio, the owner's rules of 2026-11-18 and 2026-11-22). For each reel: write the
// recipe, ask lib/reel/retention.ts what is due, delete it, and record what was taken in reel.json's `film.archived`;
// then the exports root's reel copies no reel's rules took (./archiveExports.ts).
//
// THE ORDER IS THE GATE RECORD'S (registry review-iteration-loops/gate-record-outlives-the-media):
//   1. the keeper first - recipe.json + RECIPE.md are written before anything is deleted, so a crash after a
//      delete never leaves a film with neither its media nor its record;
//   2. only due files are touched; an undecided film keeps everything but what its idle cap takes;
//   3. the destruction is RECORDED IN THE ITEM, never by removing the item: each deleted file gets an `archived`
//      row (name, bytes, sha, rule, time). A file found already gone is recorded once, marked `foundMissing`, so
//      "deleted by the sweep" and "lost" stay different states;
//   4. the recipe is written again after the deletions, so it lists them.
// Delete and record are separate writes; a crash between them is healed by step 3 on the next sweep.
//
// ONE SWEEP AT A TIME, ACROSS PROCESSES: the worker's timer and the weekly scheduled task (pipeline/reel-archive-
// task.ps1) may fire together, so a deleting sweep holds `<reelsRoot>/.archive.lock` and a second one returns
// `busy` without touching anything. Under the lock a record row is written once (a row already there, same file
// and instant, is not added again; a `foundMissing` row is not added over a file already recorded).
//
// A guard's refusal (a bed with no recorded prompt) is part of the report, never an error: the rest still goes.
// `dry` counts what would go and deletes nothing (the CLI's --dry, and "count before you destroy").

import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

import type { Store } from "@gt/kernel/store";
import { publicationOfIn } from "@gt/kernel/slots/read";

import { acquireLock } from "../diskTx.ts";
import { exportsRoot } from "../publish/exports.ts";
import { kernel } from "../kernelProcess.ts";
import { reelExportId, reelSlotId } from "../producers/reelActs.ts";
import { mutateState, readState } from "../producers/reel/folder.ts";
import { kernelExportSlots, sweepOrphanExports, type ExportSlots, type OrphanExport } from "./archiveExports.ts";
import { filmStageOf } from "./film.ts";
import { buildRecipe, writeRecipe } from "./recipe.ts";
import { planRetention, STRAY_DIRS, STRAY_FILE, strayPlan, type DueFile, type FacePublication, type Refusal } from "./retention.ts";
import { listReelSlugs, readVerdicts, reelDir, reelsRoot } from "./store.ts";
import { FILM_DIR, FILM_FACES, type ArchivedFile, type FilmFace, type ReelState } from "./types.ts";

export type SweptReel = {
  readonly slug: string;
  readonly deleted: readonly ArchivedFile[];
  /** Files due but already gone, recorded now. */
  readonly missing: readonly ArchivedFile[];
  /** Deletions a guard refused, each with its sentence. */
  readonly refused: readonly Refusal[];
  readonly error?: string;
};

export type SweepReport = {
  readonly reels: number;
  readonly files: number;
  readonly bytes: number;
  readonly dry: boolean;
  readonly swept: readonly SweptReel[];
  /** The exports root's reel copies no reel's rules took; `skipped` says why that pass did not run. */
  readonly exports: { readonly deleted: readonly OrphanExport[]; readonly skipped?: string; readonly unrecorded?: readonly string[] };
  /** Another sweep held the lock: this one touched nothing. */
  readonly busy?: string;
};

export type SweepOptions = {
  readonly now: Date;
  readonly dry?: boolean;
  /** One reel only (the exports pass is then skipped: it is the whole root's). */
  readonly slug?: string;
  /** A face's publication by slot id; production reads the kernel's publications table. */
  readonly publication?: (slotId: string) => FacePublication | undefined;
  /** The slots naming an exports-root copy; production reads the kernel's slots table. */
  readonly exportSlots?: ExportSlots;
};

const sizeOf = (abs: string): Promise<number | undefined> => stat(abs).then((s) => (s.isFile() ? s.size : undefined), () => undefined);

/** A folder's bytes, every file under it; undefined when it is not a folder. */
async function dirBytes(abs: string): Promise<number | undefined> {
  const entries = await readdir(abs, { withFileTypes: true }).catch(() => undefined /* drop: not a folder reads as undefined */);
  if (entries === undefined) return undefined;
  let n = 0;
  for (const e of entries) {
    const p = path.join(abs, e.name);
    n += e.isDirectory() ? ((await dirBytes(p)) ?? 0) : ((await sizeOf(p)) ?? 0);
  }
  return n;
}

/** The kernel's publication of a slot, or undefined (no store, no slot, not published). */
function kernelPublication(store: Store | undefined): (slotId: string) => FacePublication | undefined {
  return (slotId) => {
    if (store === undefined) return undefined;
    const r = store.read((x) => publicationOfIn(x, slotId));
    return r.ok && r.value !== undefined ? { at: r.value.publishedAt, dry: r.value.dry } : undefined;
  };
}

function absOf(dir: string, file: string): string {
  if (file.startsWith("exports:")) return path.join(exportsRoot(), file.slice("exports:".length));
  if (file.startsWith("reel:")) return path.join(dir, file.slice("reel:".length));
  return path.join(dir, FILM_DIR, file);
}

/** True when this exact file (name, and sha when it has one) is already in the record. */
const recorded = (state: ReelState, d: Pick<DueFile, "file" | "sha">): boolean => (state.film?.archived ?? []).some((a) => a.file === d.file && (d.sha === undefined || a.sha === undefined || a.sha === d.sha));

/** Delete what exists of `due` (folders whole); what is gone is a `missing` row when it had bytes to lose. */
async function take(dir: string, state: ReelState, due: readonly DueFile[], at: string, dry: boolean): Promise<{ deleted: ArchivedFile[]; missing: ArchivedFile[] }> {
  const deleted: ArchivedFile[] = [];
  const missing: ArchivedFile[] = [];
  for (const d of due) {
    const abs = absOf(dir, d.file);
    const folder = d.file.endsWith("/");
    const size = folder ? await dirBytes(abs) : await sizeOf(abs);
    const row = (bytes: number, gone: boolean): ArchivedFile => ({ file: d.file, bytes, rule: d.rule, at, ...(d.sha === undefined ? {} : { sha: d.sha }), ...(gone ? { foundMissing: true } : {}) });
    if (size === undefined) {
      // Already gone: record it once (a mix that was never made is not "missing" - it has no bytes and no sha).
      if (!recorded(state, d) && d.bytes > 0) missing.push(row(d.bytes, true));
      continue;
    }
    if (!dry) await rm(abs, { recursive: folder, force: true });
    deleted.push(row(size, false));
  }
  return { deleted, missing };
}

/** The stray names that exist now: STRAY_DIRS that are folders, and film-root proof stills. */
async function presentStrays(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const s of STRAY_DIRS) if (await stat(absOf(dir, s.file)).then((x) => x.isDirectory(), () => false)) out.push(s.file);
  const root = await readdir(path.join(dir, FILM_DIR), { withFileTypes: true }).catch(() => []);
  for (const e of root) if (e.isFile() && STRAY_FILE.test(e.name)) out.push(e.name);
  return out;
}

/** Sweep one reel. Never throws for a reel's own trouble: it comes back as `error`. */
export async function archiveReel(slug: string, o: SweepOptions & { readonly store?: Store }): Promise<SweptReel> {
  const dir = reelDir(slug);
  const dry = o.dry === true;
  try {
    const state = await readState(dir);
    const verdicts = await readVerdicts(dir);
    const stage = filmStageOf(state, verdicts);
    const release = verdicts.stops.release;
    const round = release?.round ?? 1;
    const pubOf = o.publication ?? kernelPublication(o.store);
    const published = FILM_FACES.flatMap((face) => {
      const slotId = reelSlotId(slug, face, round);
      const p = pubOf(slotId);
      return p === undefined ? [] : [{ face, slotId, at: p.at, dry: p.dry }];
    });
    const pubByFace = (face: FilmFace): FacePublication | undefined => published.find((p) => p.face === face);

    // 1. The keeper first.
    if (!dry) await writeRecipe(dir, await buildRecipe({ dir, state, stage, verdicts, published, now: o.now }));
    const film = state.film;
    if (film === undefined) return { slug, deleted: [], missing: [], refused: [] };

    const at = o.now.toISOString();
    const plan = planRetention({
      film,
      stage,
      now: o.now,
      published: pubByFace,
      exportOf: (face) => `${reelExportId(slug, face, round)}.mp4`,
      ...(release?.verdict === "keep" ? { releasedAt: release.at } : {}),
    });
    const first = await take(dir, state, plan.due, at, dry);

    // 2. The working folders go with the masters: once both are gone, a still or a seat's workspace pictures a film no one keeps.
    const strays = strayPlan(film, new Set(first.deleted.map((d) => d.file)), await presentStrays(dir));
    const second = await take(dir, state, strays.due, at, dry);
    const deleted = [...first.deleted, ...second.deleted];
    const missing = [...first.missing, ...second.missing];

    // 3. The record, in the item - each row once, whoever else recorded since this sweep read the state.
    const rows = [...deleted, ...missing];
    if (rows.length > 0 && !dry) {
      const next = await mutateState(dir, (s) => {
        if (s.film === undefined) return s;
        const have = s.film.archived ?? [];
        const fresh = rows.filter((r) => !have.some((a) => a.file === r.file && a.at === r.at) && (r.foundMissing !== true || !recorded(s, r)));
        return fresh.length === 0 ? s : { ...s, film: { ...s.film, archived: [...have, ...fresh] }, updatedAt: at };
      });
      // 4. The recipe again, so it lists what was just taken.
      await writeRecipe(dir, await buildRecipe({ dir, state: next, stage, verdicts, published, now: o.now }));
    }
    return { slug, deleted, missing, refused: [...plan.refused, ...strays.refused] };
  } catch (e) {
    return { slug, deleted: [], missing: [], refused: [], error: e instanceof Error ? e.message : String(e) };
  }
}

const LOCK = ".archive.lock";
/** A deleting sweep never waits for another: it says so and leaves. Stale past the worker timer's deadline twice. */
const LOCK_TIMING = { staleMs: 30 * 60_000, waitMs: 0 };

/** Sweep every reel (or one), then the exports root. The store is the process's kernel unless readers are given. */
export async function sweepReels(o: SweepOptions & { readonly store?: Store }): Promise<SweepReport> {
  let store = o.store;
  if (store === undefined && (o.publication === undefined || o.exportSlots === undefined)) {
    const k = kernel();
    if (k.ok) store = k.value.store;
  }
  const dry = o.dry === true;
  let release: (() => Promise<void>) | undefined;
  if (!dry) {
    try {
      release = await acquireLock(path.join(reelsRoot(), LOCK), { by: "reel-archive", timing: LOCK_TIMING });
    } catch (e) {
      const busy = `another sweep holds ${path.join(reelsRoot(), LOCK)}: ${e instanceof Error ? e.message : String(e)}`;
      return { reels: 0, files: 0, bytes: 0, dry, swept: [], exports: { deleted: [], skipped: "busy" }, busy };
    }
  }
  try {
    const slugs = o.slug === undefined ? await listReelSlugs() : [o.slug];
    const swept: SweptReel[] = [];
    for (const slug of slugs) swept.push(await archiveReel(slug, { ...o, ...(store === undefined ? {} : { store }) }));
    const slots = o.exportSlots ?? (store === undefined ? undefined : kernelExportSlots(store));
    let exports: SweepReport["exports"];
    if (o.slug !== undefined) exports = { deleted: [], skipped: "one reel was asked for" };
    else if (slots === undefined) exports = { deleted: [], skipped: "the kernel store did not open, so no slot can be read" };
    else {
      const taken = new Set(swept.flatMap((s) => s.deleted.map((d) => d.file)).filter((f) => f.startsWith("exports:")));
      const r = await sweepOrphanExports({ now: o.now, dry, slots, taken });
      exports = { deleted: r.deleted, ...(r.error === undefined ? {} : { skipped: r.error }), ...(r.unrecorded === undefined ? {} : { unrecorded: r.unrecorded }) };
    }
    const files = [...swept.flatMap((s) => s.deleted), ...exports.deleted.map((x) => x.file)];
    return { reels: swept.length, files: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0), dry, swept, exports };
  } finally {
    await release?.();
  }
}
