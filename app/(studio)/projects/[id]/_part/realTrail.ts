import "server-only";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { PartDiff, PartGroup } from "@gt/domain/partView";
import { isGateLanding } from "@gt/kernel/parts/core";
import { partRow, recordsAfter, writePartIn, type PartOutcome } from "@gt/kernel/parts/driver";
import type { OpRow } from "@gt/kernel/parts/schema";
import type { Reader, Tx } from "@gt/kernel/store";

import { chainOf, unitsOf, type FramesRec } from "./fixtureFrames.ts";
import { groupsOf, namesOf, restoreGroups, type Snap } from "./framesGroups.ts";
import { later } from "./kinds.ts";
import { dataOf, sceneOf } from "./realScene.ts";
import { diffData } from "./trailDiff.ts";

// THE REAL SIDE'S TRAIL READS (tiger C1): what one row of the part's log changed, as the kind's
// own view computed over the project's records just before and just after it (kernel
// `recordsAfter`: every later row put back to its BEFORE), or over two rows' results. A read: it
// writes nothing. The records are as they were; the plan, look and clock they are read with are
// today's - "the records as they were, read now". And a Frames landing restored by group (tiger
// L2, ./framesGroups.ts), one op at a rev.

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
  const r0 = row.value.row;
  const g = s.value.kind === "frames" && r0.act === "land" && !isGateLanding(r0) && against === undefined ? grouped(r, projectId, key, now, r0, row.value.project) : null;
  if (g !== null && !g.ok) return g;
  return ok({ n, against: against ?? null, ...diffData(before.value, after.value), ...(g === null ? {} : { groups: g.value.groups }) });
}

/* ── a Frames landing restored by group (tiger L2) ────────────────────────── */

const FRAMES_KEYS: ReadonlySet<string> = new Set(["frames", "frames-alts"]);
/** A writer as the kernel names one (core.ts `writerOf`). */
const whoOf = (x: OpRow): string => (x.act === "land" ? `${x.by} (${x.label})` : `${x.by}: ${x.label}`);

type Held = Snap & { readonly rec: FramesRec };

/** The Frames record's units and alternatives as they stood just after row `seq` (Infinity: now). */
function snapAt(r: Reader, projectId: string, key: string, now: number, project: readonly OpRow[], seq: number): Result<Held> {
  const s = sceneOf(r, projectId, key, now, recordsAfter(r, projectId, project, seq));
  if (!s.ok) return s;
  const rec = s.value.ctx.rec("frames");
  return ok({ rec, units: unitsOf(s.value.ctx, rec), alts: rec.alts });
}

function grouped(r: Reader, projectId: string, key: string, now: number, row: OpRow, project: readonly OpRow[]): Result<{ before: Snap; current: Held; groups: PartGroup[] }> {
  const before = snapAt(r, projectId, key, now, project, row.seq - 1);
  if (!before.ok) return before;
  const after = snapAt(r, projectId, key, now, project, row.seq);
  if (!after.ok) return after;
  const current = snapAt(r, projectId, key, now, project, Number.POSITIVE_INFINITY);
  if (!current.ok) return current;
  const moves: { who: string; snap: Snap }[] = [];
  for (const x of project) {
    if (x.seq <= row.seq || !x.writes.some((w) => FRAMES_KEYS.has(w.key))) continue;
    const at = snapAt(r, projectId, key, now, project, x.seq);
    if (!at.ok) return at;
    moves.push({ who: whoOf(x), snap: at.value });
  }
  return ok({ before: before.value, current: current.value, groups: groupsOf(before.value, after.value, current.value, moves) });
}

/** Restore the named groups of a Frames landing as ONE op at a rev, inside the caller's transaction:
 *  the three-way groups recomputed from what this transaction reads, the whole ask refused when one
 *  group moved, every unselected value kept as it is now. ⌫ re-applies the landing's groups. */
export function restoreIn(t: Tx, projectId: string, key: string, now: number, i: { readonly baseRev: number; readonly n: number; readonly groups: readonly string[]; readonly by: Actor }): Result<PartOutcome> {
  const s = sceneOf(t, projectId, key, now);
  if (!s.ok) return s;
  if (s.value.snap.rev !== i.baseRev) return ok({ kind: "conflict", rev: s.value.snap.rev });
  if (s.value.kind !== "frames") return err("refused", `a ${s.value.kind} landing is reverted whole; only Frames restores by plate or layer`);
  const at = { projectId, partId: s.value.part.id };
  const row = partRow(t, at, i.n);
  if (!row.ok) return row;
  const r0 = row.value.row;
  if (r0.act !== "land") return err("refused", `${r0.label} is not a landing`);
  if (isGateLanding(r0)) return err("refused", `${r0.label} is the Board's cull; it is reversed on the Board`);
  const g = grouped(t, projectId, key, now, r0, row.value.project);
  if (!g.ok) return g;
  const next = restoreGroups(g.value.before, g.value.groups, g.value.current, i.groups, r0.label);
  if (!next.ok) return next;
  const cur = g.value.current.rec;
  const rec: FramesRec = { ...cur, units: next.value.units, alts: next.value.alts, renderId: cur.renderId ?? chainOf(s.value.ctx)?.id ?? null };
  const writes = later("frames").writes(s.value.ctx, rec);
  return writePartIn(t, { ...at, baseRev: i.baseRev, act: "op", op: { restore: i.n, groups: i.groups }, label: `restore ${namesOf(i.groups)} from #${i.n}`, by: i.by, next: () => ok(writes) });
}
