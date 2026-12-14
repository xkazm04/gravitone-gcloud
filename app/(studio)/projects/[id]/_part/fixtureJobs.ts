import "server-only";

import { isEditorKind, type PartView } from "@gt/domain/partView";
import type { WorkPlanPart } from "@gt/domain/produce";

import { fixtureProduce } from "../../_port/port.ts";
import { FIRST_ACT } from "./fixtureWorld/land.ts";

// A fixture part's Plan job as its view draws it - running, or its failure in the job's own words.
// Split from ./fixture.ts for the 400-line rule when the trail (tiger C1) needed room there;
// nothing here changed in the split.

/** The part's Plan job while it runs (the real side reads its events, ./realScene.ts runningOf). The
 *  act is the kind's generating act; a kind with none has no act to name and shows nothing. */
export function runningOf(part: WorkPlanPart): PartView["running"] {
  if (part.jobState !== "running" || part.jobId === undefined || !isEditorKind(part.kind)) return [];
  const act = FIRST_ACT[part.kind];
  const job = fixtureProduce().listJobs();
  const stage = job.ok ? job.value.find((j) => j.id === part.jobId)?.stage : undefined;
  return act === undefined ? [] : [{ jobId: part.jobId, act, since: part.schedule?.start ?? new Date(0).toISOString(), ...(stage === undefined ? {} : { stage }) }];
}

/** The part's newest job when it failed, in the job record's own words (the Plan's `error`). */
export function failedOf(part: WorkPlanPart): { failed?: NonNullable<PartView["failed"]> } {
  if (part.jobId === undefined || (part.jobState !== "failed" && part.jobState !== "interrupted")) return {};
  return { failed: { jobId: part.jobId, state: part.jobState, ...(part.error === undefined ? {} : { error: part.error }) } };
}

