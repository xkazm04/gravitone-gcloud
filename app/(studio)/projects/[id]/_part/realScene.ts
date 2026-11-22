import "server-only";

import { keyOf, projectRead, type ProjectRead } from "@/lib/parts/context";
import { partHistory, partTrail, readPartIn, type PartSnapshot } from "@gt/kernel/parts/driver";
import type { Current } from "@gt/kernel/parts/core";
import type { StepKind } from "@gt/domain/steps/registry";
import type { Reader } from "@gt/kernel/store";
import { projectLookIn } from "@gt/producers/frames/look";
import { runningActs } from "@gt/producers/research/partJob";
import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { WorkPlanPart } from "@gt/domain/produce";
import { parseJsonAt } from "@gt/domain/door";
import { jobSchema } from "@gt/domain/job";
import { HISTORY_SHOWN, OPS_SHOWN, actBelongs, isEditorKind, opLabel, type EditorKind, type PartFailed, type PartOp, type PartProject, type PartRef, type PartRunning, type PartView, type ResearchOp, type ScriptOp } from "@gt/domain/partView";

import type { Who } from "../../_port/port.ts";
import { keptTakes } from "../../_port/realChoices.ts";
import { RESEARCH, type ResearchRec } from "./fixtureResearch.ts";
import { SCRIPT, type ScriptRec } from "./fixtureScript.ts";
import type { Ctx } from "./fixture.ts";
import { isLaterKind, later, recReader, type KCtx } from "./kinds.ts";
import { changed, type Obj } from "./realRecs.ts";
import { researchOf, researchRecords } from "./realResearch.ts";
import { scriptOf, scriptRecords } from "./realScript.ts";

// THE REAL SIDE'S SCENE (L36; split out of ./real.ts by L43): one part read from the kernel in
// one reader - its project's plan, its records mapped to every editor kind's working record - and
// what the port derives from it: the view and the next records an op writes.

export type Scene = { readonly read: ProjectRead; readonly ctx: KCtx; readonly part: WorkPlanPart; readonly kind: EditorKind; readonly snap: Pick<PartSnapshot, "records" | "rev"> };

export const OPERATOR: Actor = { kind: "operator", id: "operator" };

/** Who acts, as the part's op log and its act's job name them: the operator unless a caller says
 *  otherwise (the MCP door names its agent, ../../_port/port.ts `Who`). */
export const actorOfWho = (w: Who | undefined): Actor => (w === undefined ? OPERATOR : { kind: w.kind ?? "operator", id: w.who ?? "operator" });

export function unwrap<T>(r: Result<Result<T>>): Result<T> {
  return r.ok ? r.value : r;
}

/** `records`, when given, stands in for the store's (the trail reads a part over a past state of
 *  them, ./realTrail.ts); everything else - plan, look, clock - is read now. */
export function sceneOf(r: Reader, projectId: string, key: string, now: number, records?: Current): Result<Scene> {
  const read = projectRead(r, projectId, now);
  const part = read.plan.parts.find((p) => keyOf(projectId, p.id) === key);
  if (part === undefined || !isEditorKind(part.kind) || !("options" in part)) return err("not-found", `no editor for ${key} in ${read.plan.project.title}`);
  // EVERY EDITOR KIND HOLDS STEP RECORDS (L43 declared the album's and the explainer's): this
  // assignment is the forcing function - an editor kind with no record door does not compile.
  const kind: EditorKind & StepKind = part.kind;
  const read0 = readPartIn(r, { projectId, partId: part.id });
  const snap = records === undefined ? read0 : { ...read0, records };
  const p = read.plan.project;
  const project: PartProject = { id: p.id, title: p.title, recipe: p.recipe, recipeLabel: p.recipeLabel, discipline: read.discipline, targetS: read.targetS };
  // The Library's takes, read once per scene and only by a part that asks (an album's track).
  let takes: ReturnType<typeof keptTakes> | undefined;
  const base: Ctx = { project, plan: read.plan, now, research: () => researchOf(project, snap.records), look: projectLookIn(r, p.styleId), take: (id) => (takes ??= keptTakes()).find((t) => t.id === id) };
  const ctx: KCtx = { ...base, rec: recReader({ research: base.research, script: () => scriptOf(snap.records), later: (k) => later(k).fromRecords(snap.records, base) }), records: () => snap.records };
  return ok({ read, ctx, part, kind, snap });
}

const verdictOf = (s: Scene, kind: EditorKind) => (isLaterKind(kind) ? later(kind).verdict(s.ctx) : kind === "research" ? RESEARCH.verdict(s.ctx, s.ctx.research()) : SCRIPT.verdict(s.ctx, scriptOf(s.snap.records)));
const refOf = (projectId: string, p: { id: string; kind: PartRef["kind"]; label: string }): PartRef => ({ partId: p.id, key: keyOf(projectId, p.id), kind: p.kind, label: p.label });

/**
 * The part's jobs that have not ended, as the view's `running`: an act this editor offers, and the
 * Plan's own launch of the part (act null - fable-ten A: it was dropped here, so a job launched
 * from the Plan left the part screen blank while it ran). An INTERRUPTED job is not running: it
 * waits on a retry, and the view draws it once, as `failed` (failedOf below).
 */
function runningOf(r: Reader, partId: string, kind: EditorKind): PartRunning[] {
  return runningActs(r, partId).flatMap((j) => {
    const act = j.act;
    if (j.state === "interrupted" || (act !== null && !actBelongs(kind, act))) return [];
    const since = r.get("SELECT at FROM events WHERE type = 'job.enqueued' AND subject_id = ? ORDER BY seq LIMIT 1", j.jobId)?.["at"];
    return [{ jobId: j.jobId, act, since: typeof since === "string" ? since : new Date(0).toISOString(), ...(j.stage === undefined ? {} : { stage: j.stage }) }];
  });
}

/**
 * The part's NEWEST job when it ended failed or interrupted (fable-ten A): the Plan launch's
 * `job:part:<part>` and every act's `job:part:<part>:<act...>` (@gt/producers partJob's own
 * spelling), newest by the jobs table's insertion order `n`. A newer job - running, done, anything
 * - is the newest and clears it, so a retry that landed leaves nothing drawn. The error is the job
 * record's own message, verbatim.
 */
export function failedOf(r: Reader, partId: string): PartFailed | undefined {
  const row = r.get("SELECT record FROM jobs WHERE id = ? OR substr(id, 1, ?) = ? ORDER BY n DESC LIMIT 1", `job:part:${partId}`, `job:part:${partId}:`.length, `job:part:${partId}:`);
  if (row === undefined) return undefined;
  const j = parseJsonAt("job record", jobSchema, String(row["record"]));
  if (!j.ok) throw j.error;
  const job = j.value;
  if (job.of.kind !== "part" || job.of.id !== partId || (job.state !== "failed" && job.state !== "interrupted")) return undefined;
  return { jobId: job.id, state: job.state, ...(job.error === undefined ? {} : { error: job.error.message }) };
}

const withFailed = (f: PartFailed | undefined): { failed?: PartFailed } => (f === undefined ? {} : { failed: f });

export function viewOf(r: Reader, s: Scene): PartView {
  const id = s.ctx.project.id;
  const byId = new Map(s.read.plan.parts.map((p) => [p.id, p]));
  const base = {
    projectId: id,
    partId: s.part.id,
    key: keyOf(id, s.part.id),
    rev: s.snap.rev,
    project: s.ctx.project,
    upstream: {
      missing: s.part.after.flatMap((up) => {
        const p = byId.get(up);
        return p === undefined || !isEditorKind(p.kind) || verdictOf(s, p.kind).state === "ready" ? [] : [refOf(id, p)];
      }),
    },
    // A gate's packet and a slot's slot ride on its tab, read by the plan (gateFacts), so the walk's
    // "next" opens what exists (../../_plan/doors.ts nextDoor) - only what exists is set.
    // The plan read names a gate by its verdict mode (`◆ matrix-cull`); a tab names the part it
    // judges, as the fixture side does (`verdict · frames`): the walk is read by part, not by mode.
    tabs: s.read.plan.parts.map((p) => ({
      ...refOf(id, p.kind === "gate" && "judges" in p && typeof p.judges === "string" ? { ...p, label: `verdict · ${byId.get(p.judges)?.kind ?? p.label}` } : p),
      editor: isEditorKind(p.kind),
      verdict: isEditorKind(p.kind) ? verdictOf(s, p.kind).state : null,
      ...("packetId" in p && p.packetId !== undefined ? { packetId: p.packetId } : {}),
      ...("slotId" in p && p.slotId !== undefined ? { slotId: p.slotId } : {}),
    })),
    ops: partTrail(r, { projectId: id, partId: s.part.id }, OPS_SHOWN).map((o) => ({ n: o.n, label: o.label, by: o.by, at: o.at })),
    history: partHistory(r, { projectId: id, partId: s.part.id }, HISTORY_SHOWN),
    running: runningOf(r, s.part.id, s.kind),
    ...withFailed(failedOf(r, s.part.id)),
  };
  if (isLaterKind(s.kind)) return later(s.kind).view(s.ctx, base);
  if (s.kind === "research") {
    const rec = s.ctx.research();
    return { ...base, kind: "research", verdict: RESEARCH.verdict(s.ctx, rec), acts: RESEARCH.acts(s.ctx, rec), data: RESEARCH.data(s.ctx, rec) };
  }
  const rec = scriptOf(s.snap.records);
  return { ...base, kind: "script", verdict: SCRIPT.verdict(s.ctx, rec), acts: SCRIPT.acts(s.ctx, rec), data: SCRIPT.data(s.ctx, rec) };
}

/** The part's view data alone, over the scene's records (the trail's differ, ./trailDiff.ts). */
export function dataOf(s: Scene): unknown {
  if (isLaterKind(s.kind)) return later(s.kind).data(s.ctx);
  return s.kind === "research" ? RESEARCH.data(s.ctx, s.ctx.research()) : SCRIPT.data(s.ctx, scriptOf(s.snap.records));
}

/* ── what an op writes ────────────────────────────────────────────────────── */

export type OpPlan = { act: "op"; label: string; by: Actor; next: Result<Record<string, Obj>>; raw: unknown };

const RESEARCH_OPS: ReadonlySet<string> = new Set<ResearchOp["op"]>(["descope", "restore", "like", "deepen", "confirm-scope", "queue-follow-up", "drop-follow-up", "decide-effect", "set-face", "pick-beat", "compose-spine", "set-brief", "pick-idea"]);
const isResearchOp = (op: PartOp): op is ResearchOp => RESEARCH_OPS.has(op.op);
const isScriptOp = (op: PartOp): op is ScriptOp => !RESEARCH_OPS.has(op.op);
const nope = (kind: string): Result<never> => err("invalid", `not a ${kind} op`);

/** The next records an op writes, through L38's per-kind function (research, script). */
function nextOf(s: Scene, f: { research: (rec: ResearchRec) => Result<ResearchRec>; script: (rec: ScriptRec) => Result<ScriptRec> }): Result<Record<string, Obj>> {
  if (s.kind === "research") {
    const prev = s.ctx.research();
    const next = f.research(prev);
    return next.ok ? ok(changed(researchRecords(prev), researchRecords(next.value))) : next;
  }
  const prev = scriptOf(s.snap.records);
  const next = f.script(prev);
  return next.ok ? ok(changed(scriptRecords(prev), scriptRecords(next.value))) : next;
}

/** A later kind's op as the driver writes it: the module's next record mapped to the step records
 *  it changes (the kernel refuses a key the part neither owns nor grows). */
function laterOp(s: Scene, op: PartOp, by: Actor): OpPlan {
  if (!isLaterKind(s.kind)) return { act: "op", label: op.op, by, raw: op, next: err("internal", `${s.kind} is not a later kind`) };
  const m = later(s.kind);
  const applied = m.apply(s.ctx, op);
  return { act: "op", label: applied.ok ? applied.value.label : op.op, by, raw: op, next: applied.ok ? ok(m.writes(s.ctx, applied.value.next)) : applied };
}

/** An op on any editor kind, as the driver writes it, by the operator unless `by` names another. */
export function opPlan(s: Scene, op: PartOp, by: Actor = OPERATOR): OpPlan {
  if (isLaterKind(s.kind)) return laterOp(s, op, by);
  return {
    act: "op",
    label: opLabel(op),
    by,
    raw: op,
    next: nextOf(s, {
      research: (rec) => (isResearchOp(op) ? RESEARCH.apply(s.ctx, rec, op) : nope("research")),
      script: (rec) => (isScriptOp(op) ? SCRIPT.apply(s.ctx, rec, op) : nope("script")),
    }),
  };
}
