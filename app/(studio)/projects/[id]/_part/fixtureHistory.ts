import "server-only";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { HISTORY_SHOWN, type PartLogJob, type PartLogLine } from "@gt/domain/partView";
import type { WorkPlanPart } from "@gt/domain/produce";

import { write, type Entry, type Rec } from "./fixtureLog.ts";

// THE FIXTURE SIDE'S TRAIL OVER ITS LOG (tiger C1), pure over one record and its entries: the
// history a view carries, the record as it stood after an entry, and a landing's revert - the
// kernel's rules (@gt/kernel/parts/core.ts history, recordsAt, planRevert) in the fixture's terms.
// Here a record's "keys" are its working record's top-level fields (./fixtureLog.ts `diff`), and
// "moved since" is a field that no longer holds what the entry wrote.

const ACT: Readonly<Record<Entry<object>["kind"], PartLogLine["act"]>> = { op: "op", job: "land", undo: "undo" };

/** The record's whole log as the trail draws it, newest first, at most HISTORY_SHOWN rows. */
export function historyOf<R>(rec: Rec<R>): PartLogLine[] {
  return [...rec.log]
    .reverse()
    .slice(0, HISTORY_SHOWN)
    .map((e) => ({ n: e.n, act: ACT[e.kind], label: e.label, by: e.by, actor: e.actor, at: new Date(e.at).toISOString(), undone: e.undone, gate: e.gate !== undefined, ...(e.job === undefined ? {} : { job: e.job }) }));
}

/** A landing's job as this side knows it: dry (GRAVITONE_DRY_ONLY), nothing spent, on the route
 *  the part's chosen option names. */
export function jobOf(part: WorkPlanPart): PartLogJob {
  const o = part.options.find((x) => x.key === part.chosen) ?? part.options[0];
  return { mode: "dry", usd: 0, ...(o === undefined ? {} : { provider: o.provider, model: o.model }) };
}

/** The record as it stood just after entry `n` (0: as seeded): every later entry's BEFORE put back. */
export function recAt<R extends object>(rec: Rec<R>, n: number): R {
  let data = rec.data;
  for (const e of [...rec.log].reverse()) if (e.n > n) data = { ...data, ...e.before };
  return data;
}

/** The newest entry after `target` that wrote `field`, named as the kernel names a writer. */
function writerOf<R>(rec: Rec<R>, target: Entry<R>, field: keyof R): string {
  const later = [...rec.log].reverse().find((e) => e.n > target.n && field in e.wrote);
  return later === undefined ? "a later write" : later.kind === "job" ? `${later.by} (${later.label})` : `${later.by}: ${later.label}`;
}

/** Entry `n` of the log, or the kernel's not-found sentence. */
export function entryOf<R>(rec: Rec<R>, partId: string, n: number): Result<Entry<R>> {
  const e = rec.log.find((x) => x.n === n);
  return e === undefined ? err("not-found", `${partId} has no row ${n}`) : ok(e);
}

/** Revert a landing as `by`'s op (the kernel's `planRevert`): refused for anything but a landing,
 *  for a gate's cull, and - writer named - when a field it wrote has moved since. */
export function revertIn<R extends object>(rec: Rec<R>, target: Entry<R>, now: number, by: Actor): Result<null> {
  if (target.kind !== "job") return err("refused", `${target.label} is not a landing`);
  if (target.gate !== undefined) return err("refused", `${target.label} is the Board's cull; it is reversed on the Board`);
  for (const k of Object.keys(target.wrote) as (keyof R)[]) {
    if (rec.data[k] !== target.wrote[k]) return err("conflict", `${target.label}: ${String(k)} was rewritten by ${writerOf(rec, target, k)} since`);
  }
  write(rec, { ...rec.data, ...target.before }, { label: `revert ${target.label}`, by: by.id, actor: by.kind, kind: "op", at: now });
  return ok(null);
}
