import "server-only";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { PartDiff, PartGroup, PartOpResult } from "@gt/domain/partView";

import { partRec } from "./fixture.ts";
import { chainOf, unitsOf, type FramesRec } from "./fixtureFrames.ts";
import { OPERATOR, opWrite, type Entry, type Rec } from "./fixtureLog.ts";
import { entryOf, recAt, revertIn } from "./fixtureHistory.ts";
import { groupsOf, namesOf, restoreGroups, type Snap } from "./framesGroups.ts";
import type { KCtx } from "./kinds.ts";
import { diffData } from "./trailDiff.ts";

// THE FIXTURE SIDE'S TRAIL VERBS (tiger C1) - diffPart and revertPart as the real side answers
// them (./realTrail.ts, @gt/kernel/parts/driver revertPart): the kind's own view data over two
// states of the record, one keyed differ; a revert is an op on the same log, so ⌫ re-applies it.

export function diffPart(projectId: string, key: string, n: number, now: number, against?: number): Result<PartDiff> {
  const p = partRec(projectId, key, now);
  if (!p.ok) return p;
  const { rec, dataAt } = p.value;
  const id = `${projectId}/${key}`;
  const row = entryOf(rec, id, n);
  if (!row.ok) return row;
  const base = against === undefined ? ok(n - 1) : entryOf(rec, id, against);
  if (!base.ok) return base;
  if (against === n) return err("invalid", `row ${n} is compared with itself`);
  const before = dataAt(recAt(rec, typeof base.value === "number" ? base.value : base.value.n));
  const groups = p.value.kind === "frames" && row.value.kind === "job" && row.value.gate === undefined && against === undefined ? { groups: grouped(p.value.ctx, rec as Rec<FramesRec>, row.value as Entry<FramesRec>).groups } : {};
  return ok({ n, against: against ?? null, ...diffData(before, dataAt(recAt(rec, n))), ...groups });
}

/* ── a Frames landing restored by group (tiger L2) ────────────────────────── */

const snapOf = (ctx: KCtx, r: FramesRec): Snap => ({ units: unitsOf(ctx, r), alts: r.alts });
/** A writer as the kernel names one: a landing by its job and label, an op by who and its label. */
const whoOf = (e: Entry<FramesRec>): string => (e.kind === "job" ? `${e.by} (${e.label})` : `${e.by}: ${e.label}`);

function grouped(ctx: KCtx, rec: Rec<FramesRec>, e: Entry<FramesRec>): { before: Snap; current: Snap; groups: PartGroup[] } {
  const before = snapOf(ctx, recAt(rec, e.n - 1));
  const current = snapOf(ctx, rec.data);
  const later = rec.log.filter((x) => x.n > e.n).map((x) => ({ who: whoOf(x), snap: snapOf(ctx, recAt(rec, x.n)) }));
  return { before, current, groups: groupsOf(before, snapOf(ctx, recAt(rec, e.n)), current, later) };
}

export function restorePart(projectId: string, key: string, baseRev: number, n: number, ids: readonly string[], now: number, by: Actor = OPERATOR): Result<PartOpResult> {
  const p = partRec(projectId, key, now);
  if (!p.ok) return p;
  const { view, ctx } = p.value;
  if (p.value.kind !== "frames") return err("refused", `a ${p.value.kind} landing is reverted whole; only Frames restores by plate or layer`);
  const rec = p.value.rec as Rec<FramesRec>;
  if (rec.rev !== baseRev) {
    const v = view();
    return v.ok ? ok({ kind: "conflict", current: v.value }) : v;
  }
  const row = entryOf(rec, `${projectId}/${key}`, n);
  if (!row.ok) return row;
  const e = row.value;
  if (e.kind !== "job") return err("refused", `${e.label} is not a landing`);
  if (e.gate !== undefined) return err("refused", `${e.label} is the Board's cull; it is reversed on the Board`);
  const g = grouped(ctx, rec, e);
  const next = restoreGroups(g.before, g.groups, g.current, ids, e.label);
  if (!next.ok) return next;
  const done = opWrite(rec, { ...rec.data, units: next.value.units, alts: next.value.alts, renderId: rec.data.renderId ?? chainOf(ctx)?.id ?? null }, `restore ${namesOf(ids)} from #${n}`, now, by);
  if (!done.ok) return done;
  const v = view();
  return v.ok ? ok({ kind: "applied", view: v.value }) : v;
}

export function revertPart(projectId: string, key: string, baseRev: number, n: number, now: number, by: Actor = OPERATOR): Result<PartOpResult> {
  const p = partRec(projectId, key, now);
  if (!p.ok) return p;
  const { rec, view } = p.value;
  if (rec.rev !== baseRev) {
    const v = view();
    return v.ok ? ok({ kind: "conflict", current: v.value }) : v;
  }
  const row = entryOf(rec, `${projectId}/${key}`, n);
  if (!row.ok) return row;
  const done = revertIn(rec, row.value, now, by);
  if (!done.ok) return done;
  const v = view();
  return v.ok ? ok({ kind: "applied", view: v.value }) : v;
}
