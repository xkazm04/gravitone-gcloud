// The writer's answers to a round's reviews, and the revision that follows its decision (a
// rewrite, after a research turn when the decision asks for one). Its own file because these
// are the writer's decisions; the reviewers and the turn plumbing are in their own files.

import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { roundDir, type ReviewerPanel, validateDecision, validateDispositions } from "./critique";
import { copyDir, fileExists } from "./files";
import { critiqueTurn } from "./critiqueTurn";
import { stageTrialAmendmentInputs } from "./agentSteps";
import { ingestPatches, ingestPost } from "./ingestDraft";
import { resolveRegistryDir } from "./registryRead";
import { assertTrialSource, readExperimentSource, readOutJson, validateClaims, validateSources } from "./ingestSources";
import { readJsonFile, readRun, runDir, writeJsonAtomic } from "./store";
import { StepError, sumCost } from "./stepFailure";
import type { Claim, CritiqueDecisionRecord, Review, Source } from "./types";
import type { EngineDeps } from "./engine";

/** Copy the run's critique material into a writer workspace's inputs/. */
async function stageCritiqueInputs(ws: string, dir: string, round: number, reviews: Review[], extra: ("outline" | "answers")[]): Promise<void> {
  const inputs = path.join(ws, "inputs");
  const rd = path.join(dir, ...roundDir(round).split("/"));
  await copyDir(path.join(dir, "post"), path.join(inputs, "post"));
  await copyFile(path.join(dir, "sources.json"), path.join(inputs, "sources.json"));
  await copyFile(path.join(dir, "claims.json"), path.join(inputs, "claims.json"));
  await mkdir(path.join(inputs, "reviews"), { recursive: true });
  for (const r of reviews) await writeFile(path.join(inputs, "reviews", `${r.reviewer}.json`), `${JSON.stringify(r, null, 2)}\n`, "utf8");
  if (extra.includes("outline")) await copyFile(path.join(dir, "outline.md"), path.join(inputs, "outline.md"));
  if (extra.includes("answers")) {
    await copyFile(path.join(rd, "dispositions.json"), path.join(inputs, "dispositions.json"));
    await copyFile(path.join(rd, "decision.json"), path.join(inputs, "decision.json"));
  }
}

async function roundReviews(dir: string, round: number, panel: ReviewerPanel): Promise<Review[]> {
  const rd = path.join(dir, ...roundDir(round).split("/"));
  const out: Review[] = [];
  for (const spec of panel.reviewers) {
    const r = await readJsonFile<Review | null>(path.join(rd, "reviews", `${spec.id}.json`), null);
    if (r) out.push(r);
  }
  return out;
}

export async function writerAnswers(id: string, round: number, panel: ReviewerPanel, last: boolean, deps: EngineDeps): Promise<{ cost: number | undefined; decision: CritiqueDecisionRecord }> {
  const dir = runDir(id);
  const rd = path.join(dir, ...roundDir(round).split("/"));
  const reviews = await roundReviews(dir, round, panel);
  let decision: CritiqueDecisionRecord | undefined;
  const cost = await critiqueTurn(
    id,
    round,
    "critique",
    panel,
    deps,
    (ws) => stageCritiqueInputs(ws, dir, round, reviews, []),
    async (ws) => {
      const dispositions = validateDispositions(await readOutJson(path.join(ws, "out", "dispositions.json"), "out/dispositions.json"), reviews);
      const d = validateDecision(await readOutJson(path.join(ws, "out", "decision.json"), "out/decision.json"), round, last);
      await writeJsonAtomic(path.join(rd, "dispositions.json"), dispositions);
      await writeJsonAtomic(path.join(rd, "decision.json"), d);
      decision = d;
    },
  );
  return { cost, decision: decision! };
}

/** A critique research keeps every source's number and URL: the post, the
 *  claims and any registry patch cite them by number. */
export function assertSourcesStable(before: Source[], after: Source[]): void {
  const now = new Map(after.map((s) => [s.n, s]));
  const moved = before.filter((s) => now.get(s.n)?.url !== s.url).map((s) => `[${s.n}]`);
  if (moved.length) throw new Error(`out/sources.json dropped or renumbered ${moved.join(" ")}: existing sources keep their number and URL`);
}

/** What a research turn did to the claims it was handed. A claim has no id, so its text is its
 *  identity: one the turn no longer carries is gone, and a gone claim whose source gained a text
 *  that was not there before is read as that claim reworded (first with first, in file order);
 *  whatever is left unpaired was dropped. */
export function diffClaims(before: Claim[], after: Claim[]): { dropped: Claim[]; rewritten: { from: Claim; to: Claim }[] } {
  const kept = new Set(after.map((c) => c.text));
  const had = new Set(before.map((c) => c.text));
  const fresh = after.filter((c) => !had.has(c.text));
  const dropped: Claim[] = [];
  const rewritten: { from: Claim; to: Claim }[] = [];
  for (const c of before.filter((x) => !kept.has(x.text))) {
    const at = fresh.findIndex((x) => x.source === c.source);
    if (at < 0) dropped.push(c);
    else rewritten.push({ from: c, to: fresh.splice(at, 1)[0] });
  }
  return { dropped, rewritten };
}

export async function revise(id: string, round: number, panel: ReviewerPanel, decision: CritiqueDecisionRecord, deps: EngineDeps): Promise<number | undefined> {
  const dir = runDir(id);
  const rd = path.join(dir, ...roundDir(round).split("/"));
  const reviews = await roundReviews(dir, round, panel);
  const research = decision.decision === "research";
  let cost: number | undefined;
  try {
    if (research && !(await fileExists(path.join(rd, "researched.json")))) {
      // A trial run's re-research keeps row 1 the trial's record, field for field, as its first
      // research had to: the number-and-url check below would let a reworded title through.
      const trialSource = (await readRun(id)).trial ? await readExperimentSource(dir) : undefined;
      const stage = (ws: string) => stageCritiqueInputs(ws, dir, round, reviews, ["answers"]);
      const ingest = async (ws: string) => {
        const before = await readJsonFile<Source[]>(path.join(dir, "sources.json"), []);
        const claimsBefore = await readJsonFile<Claim[]>(path.join(dir, "claims.json"), []);
        const sources = validateSources(await readOutJson(path.join(ws, "out", "sources.json"), "out/sources.json"));
        if (trialSource) assertTrialSource(sources, trialSource);
        assertSourcesStable(before, sources);
        const claims = validateClaims(await readOutJson(path.join(ws, "out", "claims.json"), "out/claims.json"), sources);
        await writeJsonAtomic(path.join(dir, "sources.json"), sources);
        await writeJsonAtomic(path.join(dir, "claims.json"), claims);
        const { dropped, rewritten } = diffClaims(claimsBefore, claims);
        await writeJsonAtomic(path.join(rd, "researched.json"), { at: deps.now().toISOString(), sources: sources.length, added: sources.length - before.length, dropped, rewritten });
      };
      cost = sumCost(cost, await critiqueTurn(id, round, "revise-research", panel, deps, stage, ingest));
    }
    // A trial run's revision may also rewrite the amendment its draft proposed: the critique reads
    // the amendment (critiqueReviews.ts), and a finding against it can only be met here. Without
    // an out/patches.json the draft's patches stand, exactly as before.
    const isTrial = !!(await readRun(id)).trial;
    const registry = deps.registry ?? resolveRegistryDir();
    const stage = async (ws: string) => {
      await stageCritiqueInputs(ws, dir, round, reviews, ["outline", "answers"]);
      if (isTrial) await stageTrialAmendmentInputs(ws, dir, await readRun(id), registry);
    };
    const ingest = async (ws: string) => {
      await ingestPost(ws, dir);
      if (isTrial && (await fileExists(path.join(ws, "out", "patches.json")))) await ingestPatches(ws, dir, registry);
      await writeJsonAtomic(path.join(rd, "revised.json"), { at: deps.now().toISOString(), research });
    };
    cost = sumCost(cost, await critiqueTurn(id, round, "revise", panel, deps, stage, ingest));
    return cost;
  } catch (e) {
    // the research turn's cost survives a failed rewrite
    throw new StepError((e as Error).message, sumCost(cost, e instanceof StepError ? e.costUsd : undefined));
  }
}
