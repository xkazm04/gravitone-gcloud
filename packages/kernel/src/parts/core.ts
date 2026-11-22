import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { encodeRecord, isStepKey, writableBy, type StepKind } from "@gt/domain/steps/registry";
import { canonical, sha256Hex } from "../canonical.ts";
import type { OpRow, Write } from "./schema.ts";

// THE PART CORE - pure: what an op, a landing and an undo WOULD write, decided from rows already
// read. ./driver.ts reads, calls these, writes, in one transaction.
//
// Absorbed and upgraded:
//   app/_phases/_shared/records/patch.ts   a write goes through its record's door (v1: refuse a
//                                          misread record rather than write the misreading
//                                          back). KEPT: every value an op produces is encoded
//                                          through @gt/domain/steps before a row is written.
//   lib/script/trailer/ops.ts (CutLog)     undo/redo as a head over an op list, client-side,
//                                          for one record. UPGRADED to the decision kernel's
//                                          rule: undo APPENDS the inverse of the newest op
//                                          still in effect; there is no redo tail (a new op
//                                          after an undo starts the history again, linear).
//   score SpotList one-level Ctrl+Z,       session-only, gone on reload. Same upgrade.
//   cut useCut 50-deep Ctrl+Z
//
// THE INVERSE IS THE PRIOR VALUE, per record, not an op-specific inverse (decided, and why):
// there are ~30 op kinds across six editors, and a hand-written inverse per kind is a second
// implementation of each op that can disagree with the first; the prior value cannot. It is
// sound because an undo first checks that every record the op wrote still holds exactly what
// the op left (its digest). When a later writer moved one - a job landing, another part's op
// growing the record - the undo is REFUSED with that writer named: undoing a human edit must
// never erase a machine's work (registry undo-history: undo scope). Restore-forward ops (script
// history) are ordinary ops - their effect is a NEW staged version, and undoing one removes it.

export type Current = ReadonlyMap<string, Readonly<Record<string, unknown>>>;

export const digestOf = (data: unknown): string => sha256Hex(canonical(data));

/** A write and the encoded value it leaves. */
export type Planned = { readonly write: Write; readonly value: Readonly<Record<string, unknown>> };

const plain = (x: unknown): x is Readonly<Record<string, unknown>> => typeof x === "object" && x !== null && !Array.isArray(x);

/** The writes that change something: each through its door, each a record this kind may write. */
export function planWrites(kind: StepKind, current: Current, next: Readonly<Record<string, unknown>>): Result<Planned[]> {
  const may = writableBy(kind);
  const out: Planned[] = [];
  for (const [key, value] of Object.entries(next)) {
    if (!isStepKey(key)) return err("invalid", `no step record ${key}`);
    if (!may.has(key)) return err("refused", `a ${kind} part does not write ${key}`);
    const enc = encodeRecord(key, value);
    if (!enc.ok) return enc;
    if (!plain(enc.value)) return err("internal", `${key} encoded to a non-object`);
    const after = digestOf(enc.value);
    const before = current.get(key) ?? null;
    if (before !== null && digestOf(before) === after) continue;
    out.push({ write: { key, before, after }, value: enc.value });
  }
  return ok(out);
}

/** Ops whose effect stands: operator ops no undo has reversed, newest first. */
export function effective(rows: readonly OpRow[]): OpRow[] {
  const undone = new Set<number>();
  for (const r of rows) if (r.undoes !== null) undone.add(r.undoes);
  return rows.filter((r) => r.act === "op" && !undone.has(r.n)).reverse();
}

export type UndoPlan = { readonly target: OpRow; readonly writes: readonly Write[]; readonly restore: ReadonlyMap<string, Readonly<Record<string, unknown>> | null> };

/** The later writer of `key` after `target`, named as the trail names it: a landing by its job and
 *  label, an op or an undo by who made it and its label. */
function writerOf(target: OpRow, projectRows: readonly OpRow[], key: string): string {
  const later = [...projectRows].reverse().find((r) => r.seq > target.seq && r.writes.some((x) => x.key === key));
  return later === undefined ? "a later write" : later.act === "land" ? `${later.by} (${later.label})` : `${later.by}: ${later.label}`;
}

/** Every record `target` wrote still holds exactly what it left, or the conflict naming who moved
 *  it since - the check an undo and a revert both make before restoring a prior value. */
export function unmoved(target: OpRow, projectRows: readonly OpRow[], current: Current): Result<null> {
  for (const w of target.writes) {
    const now = current.get(w.key) ?? null;
    if ((now === null ? null : digestOf(now)) !== w.after) return err("conflict", `${target.label}: ${w.key} was rewritten by ${writerOf(target, projectRows, w.key)} since`);
  }
  return ok(null);
}

/** Restore what `target` overwrote, once `unmoved` holds: the writes to log and the values to put. */
function restoring(target: OpRow, current: Current): Omit<UndoPlan, "target"> {
  const writes: Write[] = [];
  const restore = new Map<string, Readonly<Record<string, unknown>> | null>();
  for (const w of target.writes) {
    writes.push({ key: w.key, before: current.get(w.key) ?? null, after: w.before === null ? null : digestOf(w.before) });
    restore.set(w.key, w.before);
  }
  return { writes, restore };
}

/**
 * Undo the newest op of THIS part still in effect. `partRows` are the part's own rows in order;
 * `projectRows` every row of the project in seq order (to name a later writer of a record).
 */
export function planUndo(partRows: readonly OpRow[], projectRows: readonly OpRow[], current: Current, by?: Actor): Result<UndoPlan> {
  const target = effective(partRows)[0];
  if (target === undefined) return err("refused", "nothing on this part is left to undo");
  // An agent undoes its own op only, never a person's (undo-scope: no undo of another actor's change).
  if (by?.kind === "agent" && target.by !== by.id) return err("refused", `${target.label} is ${target.by}'s; ${by.id} undoes only its own op`);
  const still = unmoved(target, projectRows, current);
  return still.ok ? ok({ target, ...restoring(target, current) }) : still;
}

/* ── the trail (tiger C1) ─────────────────────────────────────────────────── */

/** A Board gate's cull, landed on the part it judged (lib/parts/gates.ts `landCull`: op {gate}). */
export const isGateLanding = (row: OpRow): boolean => row.act === "land" && typeof row.op === "object" && row.op !== null && "gate" in row.op;

/** Every row of a part's log, newest first, each op marked when an undo reversed it. */
export function history(rows: readonly OpRow[]): (OpRow & { readonly undone: boolean })[] {
  const undone = new Set<number>();
  for (const r of rows) if (r.undoes !== null) undone.add(r.undoes);
  return rows.map((r) => ({ ...r, undone: undone.has(r.n) })).reverse();
}

/**
 * The project's records as they stood just after row `seq`: every later row's writes put back to
 * their BEFORE, newest first. This is "the records as they were, read now" - a view over them
 * still reads today's plan, look and clock, so it is not a time machine of the whole studio.
 */
export function recordsAt(projectRows: readonly OpRow[], current: Current, seq: number): Map<string, Readonly<Record<string, unknown>>> {
  const out = new Map(current);
  for (let i = projectRows.length - 1; i >= 0; i--) {
    const r = projectRows[i];
    if (r === undefined || r.seq <= seq) continue;
    for (const w of r.writes) {
      if (w.before === null) out.delete(w.key);
      else out.set(w.key, w.before);
    }
  }
  return out;
}

/**
 * Revert a job's landing as an OPERATOR'S op: restore what it overwrote. Refused for anything but
 * a landing (an op has ⌫), for a gate's cull (the Board's decision stays the Board's: undo-scope,
 * no undo of another actor's decision), and - with the writer named - when any record it wrote has
 * moved since (undoing a machine's work must not erase a person's later edit).
 */
export function planRevert(target: OpRow, projectRows: readonly OpRow[], current: Current): Result<Omit<UndoPlan, "target">> {
  if (target.act !== "land") return err("refused", `${target.label} is not a landing`);
  if (isGateLanding(target)) return err("refused", `${target.label} is the Board's cull; it is reversed on the Board`);
  const still = unmoved(target, projectRows, current);
  return still.ok ? ok(restoring(target, current)) : still;
}
