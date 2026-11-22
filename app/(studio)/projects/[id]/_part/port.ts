import "server-only";

import type { Result } from "@gt/domain/errors";
import type { PartActResult, PartOpResult, PartView } from "@gt/domain/partView";

import type { Who } from "../../_port/port.ts";
import type { PartPort } from "./contract.ts";
import { loadPart, opPart, partRec, partRecs, undoPart } from "./fixture.ts";
import { withCredentials } from "./cutCredentials.ts";
import { fixtureInputs } from "./fixtureHistory.ts";
import { markMoved, parentNowOf, type ParentNow } from "./deriveView.ts";
import { realPart } from "./real.ts";
import { actReceipt, confirmAct } from "./fixtureActs.ts";
import { diffPart, restorePart, revertPart } from "./fixtureTrail.ts";

// THE SEAM: which part side the editors answer from. ONE switch, `SIDE`, the produce port's shape
// (../../_port/port.ts). Wave C builds every editor against the fixture (./fixture.ts and its
// per-kind modules, which CALL the v1 intelligence in lib/); L36's records module (part_records +
// part_ops, Server-side `applyOp`/`undo` per record kind) replaces only the object `SIDE`
// selects. The page and the actions reach the port through `serverPart()` and nothing else.

type Value<R> = R extends Promise<{ readonly ok: true; readonly value: infer T } | { readonly ok: false }> ? T : never;

/** A verb may answer at once (the fixture) or after awaiting a job (the real side's `act`
 *  drives its kernel job in-process for a short wait, L37) - callers await either. */
/** Each verb takes who acts after its input (../../_port/port.ts `Who`); a caller that names no one is the operator. */
export type ServerPart = {
  readonly [K in keyof PartPort]: (...args: [...Parameters<PartPort[K]>, Who?]) => Result<Value<ReturnType<PartPort[K]>>> | Promise<Result<Value<ReturnType<PartPort[K]>>>>;
};

// The SAME switch as the produce port: a part lives in a project, so the editors and the Plan
// must read one universe (the fixture projects are not in the kernel store, nor the real ones in
// the fixture). GRAVITONE_PRODUCE_SIDE=fixture moves both.
export const SIDE: "fixture" | "real" = process.env["GRAVITONE_PRODUCE_SIDE"] === "fixture" ? "fixture" : "real";

const now = (): number => Date.now();
/** The clock a page reads once, outside render, for the times it draws. */
export const partNow = now;

// A derived Short's lineage reads `moved` against its parent as the parent is now (./deriveView.ts).
const parentNow = (parentId: string): ParentNow => {
  const p = partRecs(parentId, now());
  return p.ok ? parentNowOf(p.value.research.data, p.value.script.data) : null;
};
// A cut's credentials read every part's log (./cutCredentials.ts), attached after the view.
const credentialed = (v: PartView): PartView => {
  if (v.kind !== "cut") return v;
  const p = partRec(v.projectId, v.key, now());
  return p.ok ? withCredentials(v, p.value.ctx, () => fixtureInputs(v.projectId, p.value.ctx.plan)) : v;
};
const shown = (v: PartView): PartView => markMoved(credentialed(v), parentNow);
const view = (r: Result<PartView>): Result<PartView> => (r.ok ? { ok: true, value: shown(r.value) } : r);
const outcome = (r: Result<PartOpResult>): Result<PartOpResult> => (r.ok ? { ok: true, value: r.value.kind === "applied" ? { ...r.value, view: shown(r.value.view) } : { ...r.value, current: shown(r.value.current) } } : r);
const launched = (r: Result<PartActResult>): Result<PartActResult> => (r.ok && r.value.kind === "launched" ? { ok: true, value: { ...r.value, view: shown(r.value.view) } } : r);

/** Who acts on the fixture's log, as the real side names them (./realScene.ts `actorOfWho`). */
const as = (w: Who | undefined) => ({ kind: w?.kind ?? "operator", id: w?.who ?? "operator" });

const fixture: ServerPart = {
  loadPart: ({ projectId, key }) => view(loadPart(projectId, key, now())),
  opPart: ({ projectId, key, baseRev, op }, who) => outcome(opPart(projectId, key, baseRev, op, now(), as(who))),
  undoPart: ({ projectId, key, baseRev }, who) => outcome(undoPart(projectId, key, baseRev, now(), as(who))),
  diffPart: ({ projectId, key, n, against }) => diffPart(projectId, key, n, now(), against),
  revertPart: ({ projectId, key, baseRev, n }, who) => outcome(revertPart(projectId, key, baseRev, n, now(), as(who))),
  restorePart: ({ projectId, key, baseRev, n, groups }, who) => outcome(restorePart(projectId, key, baseRev, n, groups, now(), as(who))),
  actReceipt: ({ projectId, key, act, target }) => actReceipt(projectId, key, act, now(), target),
  act: ({ projectId, key, act, token, target }) => launched(confirmAct(projectId, key, act, token, now(), target)),
};

export function serverPart(): ServerPart {
  return SIDE === "real" ? realPart : fixture;
}
