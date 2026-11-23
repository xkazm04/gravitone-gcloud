// REJECT A REEL: KEEP ITS PROMPTS AS A REJECTED PATH, FREE ITS MEDIA (the owner's rule of 2026-11-22: "If I delete the
// item from canvas in UI, the deletion itself should be more sophisticated - keep prompts as rejected path, delete
// media files to free disk"). The one act behind the canvas reel sheet's Reject, /reels/<slug>'s drop and
// `pipeline/reel-act.mts reject`. What is kept and what goes is ./rejectPlan.ts; this file walks, records and deletes.
//
// THE ORDER (registry review-iteration-loops/gate-record-outlives-the-media, as the retention sweep keeps it):
//   1. refuse first - an agent (only the operator rejects), an open reel job (it would write into a folder being
//      emptied), a Calendar slot publishing right now;
//   2. the decision - the film stop's `drop` through decideReelStop when the film's stop is open for these bytes,
//      else the reel's own `rejected` mark in reel.json (no film, an older cut, a film whose stop holds another verdict);
//   3. the keeper - recipe.json + RECIPE.md written before anything is deleted;
//   4. the Calendar - every scheduled, missed or failed slot of the reel's exports cancelled through the kernel's own
//      cancel (soft: the rows stay, as every cancel leaves them);
//   5. the media and the exports-root copies deleted, each recorded as a `rejected` row in the item (film.archived,
//      or the mark's own list when there is no film), so the bytes freed are counted; the recipe written again.
// IDEMPOTENT: a second reject finds the reel already out of the walk and nothing left to delete, and writes nothing.
// `dry` answers the same plan and touches nothing: the confirm's count before the press.
//
// No `server-only` mark: pipeline/reel-act.mts reaches this, as it reaches decide.ts.

import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import { listSlotsIn, publicationOfIn } from "@gt/kernel/slots/read";
import { cancelSlot } from "@gt/kernel/slots/write";
import type { Store } from "@gt/kernel/store";

import { kernel } from "../kernelProcess.ts";
import { FoundryError } from "../foundry/runStore.ts";
import { reelJobsOf } from "../producers/reel.ts";
import { reelSlotId } from "../producers/reelActs.ts";
import { mutateState, readState } from "../producers/reel/folder.ts";
import { exportsRoot } from "../publish/exports.ts";
import { decideReelStop } from "./decide.ts";
import { filmStageOf, filmSubjectSha } from "./film.ts";
import { buildRecipe, writeRecipe } from "./recipe.ts";
import { exportsOfReel, planReject, rejectRecordOf, slotFate, slugOfExport, type ReelFile, type RejectTarget } from "./rejectPlan.ts";
import { listReelSlugs, readVerdicts, reelDir, roundOf, type ReelVerdict } from "./store.ts";
import { FILM_FACES, ReelError, type ArchivedFile, type FilmFace, type ReelState } from "./types.ts";

export type RejectInput = {
  readonly by: "operator" | "agent";
  /** The ledger id of whoever pressed it. */
  readonly who?: string;
  readonly reason?: string;
  /** The film stop's reason words, when the drop is recorded there (the verdict bar's chips). */
  readonly reasons?: readonly string[];
  readonly dry?: boolean;
  readonly store?: Store;
  readonly now?: () => Date;
};

export type RejectReport = {
  readonly slug: string;
  readonly dry: boolean;
  /** How the decision was (or would be) recorded. */
  readonly recorded: "drop" | "mark" | "already";
  /** What was deleted (dry: what would be), each as its record row. */
  readonly deleted: readonly ArchivedFile[];
  readonly bytes: number;
  /** Slots cancelled (dry: that would be). */
  readonly slots: readonly string[];
  /** Files kept, reel-relative. */
  readonly kept: number;
};

const CLOSED = new Set(["done", "failed", "cancelled"]);
const EXPORT_PREFIX = "video:export:";

/** Every file under the reel's folder, reel-relative, with its size. */
async function walk(dir: string, rel = ""): Promise<ReelFile[]> {
  const out: ReelFile[] = [];
  const entries = await readdir(path.join(dir, rel), { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const r = rel === "" ? e.name : `${rel}/${e.name}`;
    if (e.isDirectory()) out.push(...(await walk(dir, r)));
    else if (e.isFile()) out.push({ rel: r, bytes: (await stat(path.join(dir, r)).catch(() => undefined /* drop: a file gone mid-walk counts 0 bytes */))?.size ?? 0 });
  }
  return out;
}

function storeOf(given: Store | undefined): Result<Store> {
  if (given !== undefined) return ok(given);
  const k = kernel();
  return k.ok ? ok(k.value.store) : k;
}

/** The slots naming one of this reel's exports. */
function slotsOf(store: Store, slug: string, slugs: readonly string[]): Result<{ readonly id: string; readonly state: string }[]> {
  const r = store.read((x) => listSlotsIn(x, {}).filter((row) => row.slot.libraryItemId.startsWith(`${EXPORT_PREFIX}reel-`) && slugOfExport(row.slot.libraryItemId.slice(EXPORT_PREFIX.length), slugs) === slug));
  return r.ok ? ok(r.value.map((row) => ({ id: row.slot.id, state: row.slot.state }))) : r;
}

const rowOf = (t: Pick<RejectTarget, "file" | "bytes">, at: string): ArchivedFile => ({ file: t.file, bytes: t.bytes, rule: "rejected", at });

/** Append the reject's rows to the item: film.archived, or the mark's own list when the reel has no film. */
function withRows(s: ReelState, rows: readonly ArchivedFile[], at: string): ReelState {
  const fresh = (have: readonly ArchivedFile[]): ArchivedFile[] => rows.filter((r) => !have.some((a) => a.file === r.file && a.at === r.at));
  if (s.film !== undefined) {
    const have = s.film.archived ?? [];
    const add = fresh(have);
    return add.length === 0 ? s : { ...s, film: { ...s.film, archived: [...have, ...add] }, updatedAt: at };
  }
  // A reel with no film and no mark yet (a crash between the two writes) takes the mark with its rows.
  if (s.rejected === undefined) return { ...s, rejected: { at, by: "operator", archived: [...rows] }, updatedAt: at };
  const have = s.rejected.archived ?? [];
  const add = fresh(have);
  return add.length === 0 ? s : { ...s, rejected: { ...s.rejected, archived: [...have, ...add] }, updatedAt: at };
}

/** The reel's real publications, for the recipe (the retention sweep's reading of the same slots). */
function publishedOf(store: Store, slug: string, round: number): { readonly face: FilmFace; readonly slotId: string; readonly at: string; readonly dry: boolean }[] {
  return FILM_FACES.flatMap((face) => {
    const slotId = reelSlotId(slug, face, round);
    const r = store.read((x) => publicationOfIn(x, slotId));
    return r.ok && r.value !== undefined ? [{ face, slotId, at: r.value.publishedAt, dry: r.value.dry }] : [];
  });
}

/** Reject `slug`: record it as a rejected path, keep its prompts, delete its media. */
export async function rejectReel(slug: string, i: RejectInput): Promise<Result<RejectReport>> {
  if (i.by !== "operator") return err("refused", `reel ${slug}: only the operator rejects a reel`);
  const dry = i.dry === true;
  const now = (i.now ?? (() => new Date()))();
  const at = now.toISOString();
  const reason = i.reason?.trim();
  try {
    const dir = reelDir(slug);
    const state = await readState(dir);
    const verdicts = await readVerdicts(dir);
    const stage = filmStageOf(state, verdicts);
    const s = storeOf(i.store);
    if (!s.ok) return s;
    const store = s.value;

    // 1. Refusals, before anything is touched.
    const open = (await reelJobsOf(slug, { store })).filter((j) => !CLOSED.has(j.state));
    if (open.length > 0) return err("conflict", `reel ${slug}: ${open.map((j) => `${j.kind} ${j.jobId} is ${j.state}`).join(", ")}; reject it once the job has finished or been cancelled`);
    const slugs = await listReelSlugs();
    const slots = slotsOf(store, slug, slugs);
    if (!slots.ok) return slots;
    const going = slots.value.filter((x) => slotFate(x) === "block");
    if (going.length > 0) return err("conflict", `reel ${slug}: slot ${going.map((x) => x.id).join(", ")} is publishing now; reject it once that has finished`);
    const cancel = slots.value.filter((x) => slotFate(x) === "cancel").map((x) => x.id);

    // The plan: the decision, the folder's media, the exports-root copies.
    const film = state.film;
    const subject = film === undefined ? undefined : filmSubjectSha(film, "film");
    const held = verdicts.stops.film;
    const recorded = rejectRecordOf({ stage, hasSubject: subject !== undefined, heldOnSubject: held !== undefined && held.of === subject, marked: state.rejected !== undefined });
    const plan = planReject(await walk(dir), film !== undefined);
    const exportNames = exportsOfReel(await readdir(exportsRoot()).catch(() => []), slug, slugs);
    const targets: RejectTarget[] = [...plan.targets];
    for (const n of exportNames) targets.push({ rel: n, file: `exports:${n}`, bytes: (await stat(path.join(exportsRoot(), n)).catch(() => undefined /* drop: an export gone since the listing counts 0 bytes */))?.size ?? 0 });
    const planned = targets.map((t) => rowOf(t, at));
    const report = (deleted: readonly ArchivedFile[], cancelled: readonly string[], how: RejectReport["recorded"]): RejectReport => ({ slug, dry, recorded: how, deleted, bytes: deleted.reduce((n, d) => n + d.bytes, 0), slots: cancelled, kept: plan.kept.length });
    if (dry) return ok(report(planned, cancel, recorded));
    if (recorded === "already" && targets.length === 0 && cancel.length === 0) return ok(report([], [], "already"));

    // 2. The decision.
    if (recorded === "drop" && film !== undefined && subject !== undefined) {
      const v: ReelVerdict = { verdict: "drop", reasons: [...(i.reasons ?? [])], ...(reason === undefined || reason === "" ? {} : { note: reason }), by: "operator", at, of: subject, round: roundOf(held, subject).round };
      const d = await decideReelStop(slug, "film", v, { store: () => ok(store), by: { kind: "operator", id: i.who ?? "operator" } });
      if (!d.ok) return d;
    } else if (recorded === "mark") {
      await mutateState(dir, (x) => (x.rejected !== undefined ? x : { ...x, rejected: { at, by: "operator", ...(i.who === undefined ? {} : { who: i.who }), ...(reason === undefined || reason === "" ? {} : { reason }) }, updatedAt: at }));
    }

    // 3. The keeper first.
    const after = async (): Promise<void> => {
      const st = await readState(dir);
      const vs = await readVerdicts(dir);
      await writeRecipe(dir, await buildRecipe({ dir, state: st, stage: filmStageOf(st, vs), verdicts: vs, published: publishedOf(store, slug, vs.stops.release?.round ?? 1), now }));
    };
    await after();

    // 4. The Calendar: nothing may fire a copy that is about to be gone.
    const cancelled: string[] = [];
    for (const id of cancel) {
      const c = cancelSlot(store, id, { kind: "operator", id: i.who ?? "operator" });
      if (!c.ok) return err(c.error.code, `reel ${slug}: slot ${id} could not be cancelled, so nothing was deleted: ${c.error.message}`);
      cancelled.push(id);
    }

    // 5. The media, measured as it goes, and the record in the item.
    const deleted: ArchivedFile[] = [];
    for (const t of targets) {
      const abs = t.file.startsWith("exports:") ? path.join(exportsRoot(), t.rel) : path.join(dir, t.rel);
      const there = await stat(abs).then(() => true, () => false);
      if (!there) continue;
      await rm(abs, { recursive: t.rel.endsWith("/"), force: true });
      deleted.push(rowOf(t, at));
    }
    if (deleted.length > 0) {
      await mutateState(dir, (x) => withRows(x, deleted, at));
      await after();
    }
    return ok(report(deleted, cancelled, recorded));
  } catch (e) {
    const gone = (e instanceof FoundryError && e.status === 404) || (e instanceof ReelError && e.code === "not-found");
    return err(gone ? "not-found" : "internal", `reel ${slug}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
  }
}
