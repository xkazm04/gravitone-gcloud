import "server-only";

import { AppError, err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { isWork } from "@gt/domain/part";
import type { ComposeInput, DeriveFrom } from "@gt/domain/produce";
import { recordImportedJobIn } from "@gt/kernel/job";
import { projectRecords, writePartIn } from "@gt/kernel/parts/driver";
import { launchOf, modelOptions } from "@gt/kernel/records/options";
import { loadParts, loadProject, putPart, putProject } from "@gt/kernel/records/schema";
import { compose } from "@gt/kernel/records/write";
import type { NotPromise, Store, Tx } from "@gt/kernel/store";
import { deriveActorId, planDerive, SHORT_RECIPE } from "@/lib/script/derive";

import { basisOf, derivedResearch, derivedTitle } from "../[id]/_part/deriveView.ts";
import { researchOf, researchRecords } from "../[id]/_part/realResearch.ts";
import { scriptOf } from "../[id]/_part/realScript.ts";
import { slug } from "./names.ts";

// A DERIVED SHORT, ON THE KERNEL (tiger S3) - in ONE transaction, the way lib/import/commit.ts
// lands a v1 project: the short-form-clip project through the creation door every composed
// project goes through (records/write.ts `compose`), its clock set to the derivation's target and
// the plan LAUNCHED; the research part's work recorded as a done job through the job machine
// (`recordImportedJobIn`: queued -> running -> done, nothing claimed a lane or spent, spend
// reconciles at 0), so the Plan never buys it and its other parts read `draft` until a Plan launch
// enqueues exactly them (records/read.ts `unlaunched`); and the child's research records -
// research-notebook, research-scope (the closure kept, everything else descoped, confirmed) and
// research-lineage - landed as ONE land row by machine `derive:<parent>`. A refusal is decided
// before anything is written; a throw after rolls all of it back.

/** A store whose transactions are the caller's (lib/import/commit.ts `within`). */
function within(t: Tx, location: string): Store {
  return {
    location,
    tx: <T,>(fn: (t: Tx) => NotPromise<T>): Result<T> => ok(fn(t) as T),
    read: <T,>(fn: (r: Tx) => NotPromise<T>): Result<T> => ok(fn(t) as T),
    snapshot: () => err("refused", "a derivation's transaction takes no snapshot"),
    close: () => undefined,
  };
}

const must = <T,>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

export function deriveReal(store: Store, input: ComposeInput & { readonly from: DeriveFrom }, actor: Actor, mint: () => string): Result<{ readonly id: string }> {
  const { from } = input;
  const w = store.tx((t): Result<{ id: string }> => {
    const parent = loadProject(t, from.projectId);
    const recs = projectRecords(t, parent.id).records;
    const research = researchOf({ title: parent.title }, recs);
    const plan = planDerive(basisOf(parent.id, parent.title, research, scriptOf(recs)), from);
    if (!plan.ok) return plan;
    const title = input.title ?? derivedTitle(parent.title, plan.value.lineage.focal);
    const id = `${slug(title)}-${mint()}`;
    const styleId = input.styleId ?? parent.styleId;
    must(compose(within(t, store.location), { recipe: SHORT_RECIPE, title, ...(styleId === undefined ? {} : { styleId }) }, actor, { id }));
    const head = loadProject(t, id);
    putProject(t, { ...head, runtimeS: from.targetS, rev: head.rev + 1, launchedAt: t.at }, head.rev);
    const by: Actor = { kind: "machine", id: deriveActorId(parent.id) };
    const row = loadParts(t, id).find((x) => x.part.kind === "research");
    if (row === undefined || !isWork(row.part)) throw new AppError("internal", `${SHORT_RECIPE} plans no research part`);
    const part = row.part;
    const day = t.at.slice(0, 10);
    const picked = launchOf(part.kind, part.option, day) ?? launchOf(part.kind, modelOptions(part.kind, day)[0]?.key ?? "", day);
    if (picked === undefined) throw new AppError("internal", "derive: the research part has no option");
    const jobId = `job:part:${part.id}`;
    recordImportedJobIn(t, { id: jobId, of: { kind: "part", id: part.id }, producer: picked.producer, lane: picked.option.lane, correlation: { projectId: id }, units: part.units, data: { from: "derive", parent: parent.id, versionId: from.versionId } }, by);
    putPart(t, id, { ...row, jobId });
    const records = researchRecords(derivedResearch(researchOf({ title }, new Map()), plan.value, research.topic));
    must(writePartIn(t, { projectId: id, partId: part.id, baseRev: "current", act: "land", op: { derivedFrom: parent.id, versionId: from.versionId, focal: plan.value.lineage.focal }, label: `derived from ${parent.title}`, by, next: () => ok(records) }));
    return ok({ id });
  });
  return w.ok ? w.value : w;
}
