// The writer's answers to a round's reviews, and the revision that follows its decision (a
// rewrite, after a research turn when the decision asks for one). Its own file because these
// are the writer's decisions; the reviewers and the turn plumbing are in their own files.

import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { renameRetry } from "@/lib/renameRetry";

import { roundDir, type ReviewerPanel, validateDecision, validateDispositions } from "./critique";
import { copyDir, fileExists } from "./files";
import { critiqueTurn } from "./critiqueTurn";
import { stageTrialAmendmentInputs } from "./agentSteps";
import { ingestPatches, ingestPost } from "./ingestDraft";
import { resolveRegistryDir } from "./registryRead";
import { assertTrialSource, readExperimentSource, readOutJson, validateClaims, validateSources } from "./ingestSources";
import { readJsonFile, readRun, readTextFile, runDir, writeFileAtomic, writeJsonAtomic } from "./store";
import { StepError, sumCost } from "./stepFailure";
import type { Claim, CritiqueDecisionRecord, Review, Source } from "./types";
import type { EngineDeps } from "./engine";

/** Copy the run's critique material into a writer workspace's inputs/. `post` is the post the
 *  reviews are about: the run's own until a revision begins, then the round's kept copy. */
async function stageCritiqueInputs(ws: string, dir: string, round: number, reviews: Review[], extra: ("outline" | "answers")[], post = path.join(dir, "post")): Promise<void> {
  const inputs = path.join(ws, "inputs");
  const rd = path.join(dir, ...roundDir(round).split("/"));
  await copyDir(post, path.join(inputs, "post"));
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

/* ── what the round's reviewers read ──────────────────────────────────────── */
//
// A revision replaces post/ (and, on a trial run, the patches) file by file and only then writes
// revised.json. A drive that died in between was resumed with the round's reviews beside a post
// that was half gone or already revised, and the writer applied the same findings to it again.
// So the first thing a revision does is keep what the reviews are about, in
// critique/round-<n>/reviewed/, laid out as the run directory is, and every turn of the revision,
// on every resume, reads that copy. sources.json and claims.json are not in it: a `research`
// decision changes them on purpose before the rewrite.

/** The round's kept copy, taken on the first call. Copied under another name and renamed in, so
 *  a copy that exists is whole. */
async function reviewedCopy(dir: string, round: number, reviews: Review[], isTrial: boolean): Promise<string> {
  const held = path.join(dir, ...roundDir(round).split("/"), "reviewed");
  if (await fileExists(held)) return held;
  await assertPostReviewed(dir, round, reviews);
  const tmp = `${held}.partial`;
  await rm(tmp, { recursive: true, force: true });
  await copyDir(path.join(dir, "post"), path.join(tmp, "post"));
  if (isTrial) await replacePatches(dir, tmp);
  // the waits of the store's writeFileAtomic
  await renameRetry(tmp, held, { retries: 9, delayMs: (attempt) => 5 * (attempt + 1) });
  return held;
}

/** Refuse to keep a post the reviewers did not read. No copy beside a revise receipt means a
 *  build that kept none ran this revision, and post/ may hold what it wrote; the reviewers'
 *  prompts carry the text they read, so it can be told. */
async function assertPostReviewed(dir: string, round: number, reviews: Review[]): Promise<void> {
  const rd = roundDir(round);
  for (const f of ["post.md", "index.html"]) {
    if (!(await readTextFile(path.join(dir, "post", f)))?.trim()) throw new Error(`post/${f} is missing or empty, so round ${round}'s reviews have no post to revise: restore post/ as it was reviewed (the text of post.md is in ${rd}/prompts/), or start a new run`);
  }
  if (!(await fileExists(path.join(dir, "agent", `critique-r${round}-revise.json`)))) return;
  const md = (await readTextFile(path.join(dir, "post", "post.md")))!.trim();
  for (const r of reviews) {
    const prompt = await readTextFile(path.join(dir, rd, "prompts", `${r.reviewer}.md`));
    if (prompt !== undefined && !prompt.includes(md)) {
      throw new Error(`post/post.md is not the post round ${round}'s reviewers read (${rd}/prompts/${r.reviewer}.md): an earlier revision stopped after it began to replace post/. Restore post/ as it was reviewed, or, if post/ holds the whole revision, keep it by writing ${rd}/revised.json as {"at": "<ISO time>", "research": <true after a research decision, else false>}; then resume`);
    }
  }
}

/** Make `to`'s patches (the diffs, then the lists that name them) the ones `from` holds. */
async function replacePatches(from: string, to: string): Promise<void> {
  await rm(path.join(to, "patches"), { recursive: true, force: true });
  await copyDir(path.join(from, "patches"), path.join(to, "patches"));
  for (const name of ["patches.json", "patches.rejected.json"]) {
    if (await fileExists(path.join(from, name))) await writeFileAtomic(path.join(to, name), await readFile(path.join(from, name)));
    else await rm(path.join(to, name), { force: true });
  }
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
  const isTrial = !!(await readRun(id)).trial;
  const reviewed = await reviewedCopy(dir, round, reviews, isTrial);
  const post = path.join(reviewed, "post");
  let cost: number | undefined;
  try {
    if (research && !(await fileExists(path.join(rd, "researched.json")))) {
      // A trial run's re-research keeps row 1 the trial's record, field for field, as its first
      // research had to: the number-and-url check below would let a reworded title through.
      const trialSource = isTrial ? await readExperimentSource(dir) : undefined;
      const stage = (ws: string) => stageCritiqueInputs(ws, dir, round, reviews, ["answers"], post);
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
    // an out/patches.json the amendment it was given stands: the kept one, put back in case an
    // attempt that died had already replaced it.
    const registry = deps.registry ?? resolveRegistryDir();
    const stage = async (ws: string) => {
      await stageCritiqueInputs(ws, dir, round, reviews, ["outline", "answers"], post);
      if (isTrial) await stageTrialAmendmentInputs(ws, reviewed, await readRun(id), registry);
    };
    const ingest = async (ws: string) => {
      await ingestPost(ws, dir);
      if (isTrial) await ((await fileExists(path.join(ws, "out", "patches.json"))) ? ingestPatches(ws, dir, registry) : replacePatches(reviewed, dir));
      await writeJsonAtomic(path.join(rd, "revised.json"), { at: deps.now().toISOString(), research });
    };
    cost = sumCost(cost, await critiqueTurn(id, round, "revise", panel, deps, stage, ingest));
    return cost;
  } catch (e) {
    // the research turn's cost survives a failed rewrite
    throw new StepError((e as Error).message, sumCost(cost, e instanceof StepError ? e.costUsd : undefined));
  }
}
