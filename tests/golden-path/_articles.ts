// Shared fixtures for the article-pipeline probes (articles-*.probe.spec.ts).
//
// Every probe here runs against a THROWAWAY registry (a bare origin plus a
// clone, built by tests/fixtures/articles/registry-fixture.mjs) and a temp run
// store, with the agent — the writer and all four reviewer engines — replaced
// by tests/fixtures/articles/stub-agent.mjs and `gh` by
// tests/fixtures/articles/stub-gh.mjs. Nothing spends, nothing reaches the
// network, and the real registry is never named.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import fsp from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { closeProcessKernel } from "@gt/kernel/process";

import { REPO_LOCATING_GIT_VARS } from "@/lib/gitEnv";

export const ROOT = path.resolve(__dirname, "../..");
export const STUB_AGENT = path.join(ROOT, "tests", "fixtures", "articles", "stub-agent.mjs");
export const STUB_GH = path.join(ROOT, "tests", "fixtures", "articles", "stub-gh.mjs");
const FIXTURE = path.join(ROOT, "tests", "fixtures", "articles", "registry-fixture.mjs");

/** Every variable an article probe may set; pass to keepEnv at file scope. */
export const ARTICLE_ENV = [
  "AI_REGISTRY_DIR",
  "ARTICLES_STORE_DIR",
  "ARTICLES_AGENT_BIN",
  "ARTICLES_CODEX_BIN",
  "ARTICLES_AGY_BIN",
  "ARTICLES_REVIEWERS_FILE",
  "ARTICLES_GH_BIN",
  "ARTICLES_GIT_AUTHOR",
  "MEDIUM_DRIVER",
  "STUB_AGENT_MODE",
  "STUB_AGENT_COST",
  "STUB_AGENT_BAD_PATCH",
  "STUB_AGENT_ARGV_LOG",
  "STUB_REVIEWERS",
  "STUB_CRITIQUE_DECISIONS",
  "STUB_DISPOSITIONS",
  "STUB_RESEARCH",
  "STUB_POST_DEFECT",
  "STUB_FIX_MODE",
  "STUB_GH_LOG",
  "STUB_GH_FAIL",
  "ANTHROPIC_API_KEY",
  // Phase 4 (L30): a run is a kernel job. articleSandbox() points the kernel store at the
  // sandbox, so a route or CLI act a probe makes never writes the checkout's store.
  "GRAVITONE_STORE_PATH",
  "ARTICLES_DRY_AGENT_BIN",
  // articleSandbox() points the temp directory at the sandbox.
  "TMPDIR",
  "TEMP",
  "TMP",
  // articleSandbox() deletes these; keepEnv puts a hook's values back after.
  ...REPO_LOCATING_GIT_VARS,
] as const;

/** The three non-claude reviewer engines, each pointed at the stub in its
 *  engine's envelope. A probe that forgot this would spawn the real CLIs. */
export const STUB_ENGINE_BINS = {
  ARTICLES_CODEX_BIN: `node|${STUB_AGENT}|--as=codex`,
  ARTICLES_AGY_BIN: `node|${STUB_AGENT}|--as=agy`,
} as const;

export interface ArticleSandbox {
  dir: string;
  registry: string;
  origin: string;
  store: string;
  cleanup: () => void;
}

// THE FIXTURE IS BUILT ONCE PER PROCESS AND COPIED PER SANDBOX. Building it is ~15 git spawns
// (3.0 s measured on Windows, 2026-11-08) and every case of every article probe asked for a
// fresh one; a copy of the built tree plus one `remote set-url` is the same bytes: a bare origin
// and a clone whose `origin` points at it. Every sandbox still gets its own origin and registry,
// so no case sees another's pushes.
const TEMPLATE_BASE = tmpdir();
let template: { dir: string; registry: string; origin: string } | undefined;

function cloneRegistryFixture(into: string): { registry: string; origin: string } {
  if (!template) {
    const dir = mkdtempSync(path.join(TEMPLATE_BASE, "articles-fixture-"));
    // A subprocess, not an import: the fixture is an ES module and this lane's
    // transform loads probes as CommonJS.
    const built = JSON.parse(execFileSync(process.execPath, [FIXTURE, path.join(dir, "reg")], { encoding: "utf8" })) as { registry: string; origin: string };
    template = { dir: path.join(dir, "reg"), ...built };
    process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
  }
  cpSync(template.dir, into, { recursive: true });
  const origin = path.join(into, path.relative(template.dir, template.origin));
  const registry = path.join(into, path.relative(template.dir, template.registry));
  execFileSync("git", ["remote", "set-url", "origin", origin], { cwd: registry, stdio: "ignore", windowsHide: true });
  return { registry, origin };
}

/** A fresh registry clone and run store, with the env pointed at them. */
export function articleSandbox(): ArticleSandbox {
  // Under a git hook these name the hook's repository, and every git call the
  // article code and these probes make would act on it instead of the sandbox
  // (lib/gitEnv.ts). They are in ARTICLE_ENV, so keepEnv restores them.
  for (const k of REPO_LOCATING_GIT_VARS) delete process.env[k];
  const dir = mkdtempSync(path.join(tmpdir(), "articles-probe-"));
  const { registry, origin } = cloneRegistryFixture(path.join(dir, "reg"));
  const store = path.join(dir, "store");
  // The engine names its agent workspaces and its landing worktree
  // `<run id>-<ms>` under os.tmpdir(), and the run id is the date and the
  // topic. Two processes that run the same topic in the same millisecond (a
  // second `npm test`, --workers=4) were handed the same directory: one run's
  // agent wrote into, or its cleanup removed, the other's workspace — "git
  // worktree add: already exists", "the agent did not write out/sources.json".
  // os.tmpdir() reads these variables on every call, so a temp directory of its
  // own per sandbox takes the name out of the shared space (and cleanup()
  // removes whatever the engine leaves in it, and puts the variables back: a
  // probe that calls the sandbox without keepEnv(ARTICLE_ENV) must not leave a
  // later file a temp directory that no longer exists).
  const tmpVars = ["TMPDIR", "TEMP", "TMP"] as const;
  const savedTmp = tmpVars.map((k) => process.env[k]);
  const tmp = path.join(dir, "tmp");
  mkdirSync(tmp, { recursive: true });
  for (const k of tmpVars) process.env[k] = tmp;
  process.env.AI_REGISTRY_DIR = registry;
  process.env.ARTICLES_STORE_DIR = store;
  closeProcessKernel();
  process.env.GRAVITONE_STORE_PATH = path.join(dir, "kernel", "gravitone.sqlite");
  process.env.ARTICLES_AGENT_BIN = `node|${STUB_AGENT}`;
  Object.assign(process.env, STUB_ENGINE_BINS);
  process.env.ARTICLES_GH_BIN = `node|${STUB_GH}`;
  for (const k of [
    "STUB_AGENT_MODE",
    "STUB_AGENT_COST",
    "STUB_AGENT_BAD_PATCH",
    "STUB_AGENT_ARGV_LOG",
    "STUB_REVIEWERS",
    "STUB_CRITIQUE_DECISIONS",
    "STUB_DISPOSITIONS",
    "STUB_RESEARCH",
    "STUB_POST_DEFECT",
    "STUB_FIX_MODE",
    "STUB_GH_LOG",
    "STUB_GH_FAIL",
    "ARTICLES_GIT_AUTHOR",
    "ARTICLES_REVIEWERS_FILE",
    "MEDIUM_DRIVER",
  ])
    delete process.env[k];
  return {
    dir,
    registry,
    origin,
    store,
    cleanup: () => {
      // Windows refuses to delete a directory holding an open SQLite file.
      closeProcessKernel();
      tmpVars.forEach((k, i) => (savedTmp[i] === undefined ? delete process.env[k] : (process.env[k] = savedTmp[i])));
      // A git or stub child that has not let go of a handle yet makes Windows answer EPERM even
      // after the retries. The sandbox sits under the run's temp root, which tests/_tmpRoot.ts
      // removes at the end, so a refused delete is left to that teardown, not failed as a test.
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EPERM" && (e as NodeJS.ErrnoException).code !== "EBUSY") throw e;
      }
    },
  };
}

/* ── a drive that dies between two writes ─────────────────────────────────── */

/** Every file under `dir` by relative path, with its text: two trees are the same when these are. */
export function treeText(dir: string, rel = ""): Record<string, string> {
  if (!existsSync(path.join(dir, rel))) return {};
  return Object.assign(
    {},
    ...readdirSync(path.join(dir, rel), { withFileTypes: true }).map((e) => {
      const r = rel ? `${rel}/${e.name}` : e.name;
      return e.isDirectory() ? treeText(dir, r) : { [r]: readFileSync(path.join(dir, r), "utf8") };
    }),
  );
}

/**
 * Run `fn` and kill it before the first change under `root` that `stop` accepts: that change and
 * every later one are refused, so the disk keeps what a killed process leaves. The article store
 * has no fs port, so the node:fs/promises calls themselves are wrapped. A change is one call that
 * writes, copies, renames or removes a file or tree; the store's `.lock` is neither counted nor
 * refused (a dead holder's lock is broken by age, which is not what these probes measure).
 * Returns the changes made, and whether the kill happened.
 */
export async function killAtWrite(root: string, stop: (change: string, n: number) => boolean, fn: () => Promise<unknown>): Promise<{ made: string[]; killed: boolean }> {
  const made: string[] = [];
  let killed = false;
  const ops = ["writeFile", "copyFile", "rename", "rm"] as const;
  const real = ops.map((op) => fsp[op]);
  ops.forEach((op, i) => {
    Reflect.set(fsp, op, async (...args: unknown[]) => {
      const rel = path.relative(root, String(op === "rename" || op === "copyFile" ? args[1] : args[0])).replaceAll("\\", "/");
      if (!rel.startsWith("..") && !path.isAbsolute(rel) && !rel.endsWith(".lock")) {
        const change = `${op} ${rel.replace(/\.\d+\.\d+\.tmp$/, ".tmp")}`;
        killed ||= stop(change, made.length + 1);
        if (killed) throw new Error(`killed before ${change}`);
        made.push(change);
      }
      return Reflect.apply(real[i], fsp, args);
    });
  });
  try {
    await fn();
  } catch (e) {
    if (!killed) throw e;
  } finally {
    ops.forEach((op, i) => Reflect.set(fsp, op, real[i]));
  }
  return { made, killed };
}
