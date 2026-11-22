import "server-only";

import { err, ok, type Result } from "@gt/domain/errors";
import type { PartDiff } from "@gt/domain/partView";
import { partRow, recordsAfter } from "@gt/kernel/parts/driver";
import type { Reader } from "@gt/kernel/store";

import { dataOf, sceneOf } from "./realScene.ts";
import { diffData } from "./trailDiff.ts";

// THE REAL SIDE'S TRAIL READS (tiger C1): what one row of the part's log changed, as the kind's
// own view computed over the project's records just before and just after it (kernel
// `recordsAfter`: every later row put back to its BEFORE), or over two rows' results. A read: it
// writes nothing. The records are as they were; the plan, look and clock they are read with are
// today's - "the records as they were, read now".

/** Row `n` of this part against the state before it, or against row `against`'s result. */
export function diffIn(r: Reader, projectId: string, key: string, now: number, n: number, against?: number): Result<PartDiff> {
  const s = sceneOf(r, projectId, key, now);
  if (!s.ok) return s;
  const at = { projectId, partId: s.value.part.id };
  const row = partRow(r, at, n);
  if (!row.ok) return row;
  const base = against === undefined ? ok({ seq: row.value.row.seq - 1 }) : partRow(r, at, against);
  if (!base.ok) return base;
  const baseSeq = "row" in base.value ? base.value.row.seq : base.value.seq;
  const view = (seq: number): Result<unknown> => {
    const past = sceneOf(r, projectId, key, now, recordsAfter(r, projectId, row.value.project, seq));
    return past.ok ? ok(dataOf(past.value)) : past;
  };
  const before = view(baseSeq);
  const after = view(row.value.row.seq);
  if (!before.ok) return before;
  if (!after.ok) return after;
  if (against === n) return err("invalid", `row ${n} is compared with itself`);
  return ok({ n, against: against ?? null, ...diffData(before.value, after.value) });
}
