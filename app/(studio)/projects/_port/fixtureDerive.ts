import "server-only";

import { err, ok, type Result } from "@gt/domain/errors";
import type { ComposeInput, DeriveFrom } from "@gt/domain/produce";
import { deriveActorId, planDerive, SHORT_RECIPE } from "@/lib/script/derive";

import { partRecs } from "../[id]/_part/fixture.ts";
import { write } from "../[id]/_part/fixtureLog.ts";
import { basisOf, derivedResearch, derivedTitle } from "../[id]/_part/deriveView.ts";
import { compose } from "./fixtureActs.ts";
import { isWorkKind, optionOf, partJobId, type Universe } from "./fixture.ts";

// A DERIVED SHORT, ON THE FIXTURE SIDE (tiger S3) - the kernel side is ./realDerive.ts, and the
// two are held to each other by tests/next-server/derive-short.test.ts. From the parent's research
// and script records as they are now: the plan (lib/script/derive.ts - the band, the pinned
// version, the focus and its closure), then the short-form-clip project, LAUNCHED with its
// research recorded as a done job (the kernel's `recordImportedJobIn`: nothing claimed a lane or
// spent), its other parts jobless and `draft` until a Plan launch buys exactly them; then the
// child's research record landed as ONE job line by `derive:<parent>`. Nothing is enqueued.

export function deriveFixture(u: Universe, input: ComposeInput & { readonly from: DeriveFrom }, now: number): Result<{ readonly id: string }> {
  const { from } = input;
  const parent = partRecs(from.projectId, now);
  if (!parent.ok) return parent;
  const { ctx } = parent.value;
  const plan = planDerive(basisOf(ctx.project.id, ctx.project.title, parent.value.research.data, parent.value.script.data), from);
  if (!plan.ok) return plan;
  const styleId = input.styleId ?? u.projects.get(from.projectId)?.styleId;
  const made = compose(u, { recipe: SHORT_RECIPE, title: input.title ?? derivedTitle(ctx.project.title, plan.value.lineage.focal), ...(styleId === undefined ? {} : { styleId }), from }, now);
  if (!made.ok) return made;
  const p = u.projects.get(made.value.id);
  const research = p?.parts.find((x) => x.kind === "research");
  if (p === undefined || research === undefined || !isWorkKind(research.kind)) return err("internal", `${SHORT_RECIPE} plans no research part`);
  const option = optionOf(research.kind, research.option);
  if (option === undefined) return err("internal", "research has no option");
  p.launched = true;
  p.launchedAt = now;
  const jobId = partJobId(research.id);
  u.jobs.set(jobId, { id: jobId, of: { kind: "part", id: research.id }, projectId: p.id, partId: research.id, title: `${p.title} · research`, kind: research.kind, option, units: research.units, state: "done", order: u.order++, attempt: 1, startedAt: now, endedAt: now, stage: "derived", mode: "dry" });
  const child = partRecs(p.id, now);
  if (!child.ok) return child;
  const rec = child.value.research;
  write(rec, derivedResearch(rec.data, plan.value, parent.value.research.data.topic), { label: `derived from ${ctx.project.title}`, by: deriveActorId(ctx.project.id), kind: "job", at: now });
  return ok({ id: p.id });
}
