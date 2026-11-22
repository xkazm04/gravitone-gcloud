import "server-only";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { PartDiff, PartOpResult } from "@gt/domain/partView";

import { partRec } from "./fixture.ts";
import { OPERATOR } from "./fixtureLog.ts";
import { entryOf, recAt, revertIn } from "./fixtureHistory.ts";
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
  return ok({ n, against: against ?? null, ...diffData(before, dataAt(recAt(rec, n))) });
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
