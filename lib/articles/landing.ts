// Landing: the step that hands an approved run to the registry writer. Its own file because
// it is the one step that runs after a human's approval.
//
// A trial run's `required` patch lands whatever the approval names (lib/articles/types.ts
// `RegistryPatch.required`): approveRun records it, and this read includes it again so an
// approval written before the patch existed cannot land a post citing a missing record. A
// `challenged` or `null` trial that landed files one technique lead, so /deepen weighs the
// golden path itself; the golden path's text is never a trial's to rewrite.

import { createHash } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { buildMediumPackage } from "./mediumPackage";
import { readPatches } from "./runReads";
import { ArticleError, readJsonFile, readRun, runDir, updateRun } from "./store";
import { LandingError, landRun } from "./registryWrite";
import { appendLead } from "./trial/leads";
import { trialLead } from "./trial/registryRecord";
import { readTrialDetail } from "./trial/store";
import type { ArticleLanding, ArticleRun, PostMeta } from "./types";
import type { EngineDeps } from "./engine";

/* ── landing ───────────────────────────────────────────────────────────────── */

/** What an approval saw: the post as both of its copies are on disk, and the patches chosen, in
 *  one hash. The act writes it and `land` recomputes it. A missing file hashes as empty, so a post
 *  deleted after approval changes the digest instead of throwing. */
export async function approvalDigest(dir: string, patchIds: readonly string[]): Promise<string> {
  const h = createHash("sha256");
  for (const f of ["post.md", "index.html"]) {
    const text = await readFile(path.join(dir, "post", f), "utf8").catch(() => "");
    h.update(`${f}\0${text.length}\0${text}\0`);
  }
  h.update(`patches\0${[...new Set(patchIds)].sort().join(",")}`);
  return h.digest("hex");
}

const LEGACY_APPROVAL = "approval recorded before approvals carried a digest; the post was not checked against what was approved";

export async function land(id: string, deps: EngineDeps): Promise<void> {
  const run = await readRun(id);
  const dir = runDir(id);
  let unrendered: readonly string[] = [];
  let approvalNote: string | undefined;
  try {
    if (!run.approval) throw new ArticleError("a run with no recorded approval cannot land", 409, "not-approved");
    if (run.approval.digest === undefined) approvalNote = LEGACY_APPROVAL;
    else {
      const now = await approvalDigest(dir, run.approval.patches);
      if (now !== run.approval.digest) throw new ArticleError(`the post changed after it was approved: approved ${run.approval.digest}, on disk ${now}; approve it again`, 409, "post-changed");
    }
    const patches = (await readPatches(id)).filter((p) => p.required || run.approval!.patches.includes(p.id));
    const meta = await readJsonFile<PostMeta | null>(path.join(dir, "post", "meta.json"), null);
    if (!meta) throw new ArticleError("the post has no meta.json", 409, "no-post");
    await rm(path.join(dir, "medium"), { recursive: true, force: true });
    const pkg = await buildMediumPackage(dir, meta);
    unrendered = pkg.failedFigures;
    if (unrendered.length) console.error(`[articles] ${id}: figures that did not render to PNG: ${unrendered.join(", ")}`);
    const landing = await landRun({
      runDir: dir,
      run,
      approvedPatches: patches,
      ...(deps.registry ? { registry: deps.registry } : {}),
      now: deps.now,
      progress: (l) => updateRun(id, (r) => ({ ...r, landing: landingRecord(l, unrendered, approvalNote) }), deps.now).then(() => undefined),
    });
    // The ONE write of landedAt: the event time the canvas's 7-day expiry reads (types.ts).
    const landed = await updateRun(id, (r) => ({ ...r, status: "landed", landedAt: deps.now().toISOString(), landing: landingRecord(landing, unrendered, approvalNote) }), deps.now);
    if (landed.trial && landed.trial.verdict !== "upheld") await leadForLandedTrial(landed, deps.now());
  } catch (e) {
    const err = e as Error;
    if (e instanceof LandingError && e.output) await writeFile(path.join(dir, "landing.log"), e.output, "utf8").catch(() => undefined);
    await updateRun(
      id,
      (r) => {
        const out: ArticleRun = { ...r, status: "failed", error: `landing: ${err.message}` };
        if (e instanceof LandingError && e.landing.branch) out.landing = landingRecord(e.landing, unrendered, approvalNote);
        return out;
      },
      deps.now,
    );
  }
}

/** The landing as run.json keeps it: the registry write-back's record, where the Medium
 *  package is, and every figure that did not render to PNG for it. A figure lost at landing
 *  does not stop the landing, so this record is the only place the loss stays visible. */
export function landingRecord(landing: ArticleLanding, unrendered: readonly string[], approvalNote?: string): ArticleLanding {
  return { ...landing, medium: "medium", ...(unrendered.length ? { unrenderedFigures: [...unrendered] } : {}), ...(approvalNote !== undefined ? { approvalNote } : {}) };
}

/** The run has landed; a lead that cannot be written is logged, never a reason to fail it. */
async function leadForLandedTrial(run: ArticleRun, now: Date): Promise<void> {
  const ref = run.trial!;
  try {
    const detail = await readTrialDetail(path.join(runDir(run.id), "experiment"));
    if (!detail) throw new Error("experiment/verdict.json is missing");
    await appendLead(trialLead({ kind: "technique", prereg: detail.prereg, verdict: detail.verdict, trialId: ref.id, applicationPath: ref.applicationPath, now, runId: run.id }));
  } catch (e) {
    console.error(`[articles] ${run.id}: the landed ${ref.verdict} trial ${ref.id} left no registry lead: ${(e as Error).message}`);
  }
}
