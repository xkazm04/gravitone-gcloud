// LANE — THE MULTI-MODEL CRITIQUE (scope amendment 1), offline.
//
// lib/agent/cliSeam.ts (three engines, one read-only reviewer profile),
// lib/articles/critique.ts (the panel, the schema, the record) and the
// `critique` step of lib/articles/engine.ts, driven end to end with
// tests/fixtures/articles/stub-agent.mjs standing in for ALL THREE CLIs through
// the real seam (ARTICLES_AGENT_BIN, ARTICLES_CODEX_BIN,
// ARTICLES_AGY_BIN). Nothing spends, nothing reaches the network, the real
// registry is never named. What is pinned:
//
//   · each engine's argv and its read-only fence; the reviewer environment
//   · each engine's envelope, a 402 and a usage-limit text included, and the
//     outcome each classifies as
//   · the review / dispositions / decision schemas, refused when malformed
//   · the flow: keep after round 1; rewrite then keep; research then rewrite;
//     a last-round rewrite is not re-reviewed; one reviewer unavailable
//     continues; quorum short is `critique-quorum`; resume inside the step
//     never re-runs a reviewer whose review exists; a malformed review gets one
//     retry; a reviewer's write is recorded
//   · a revision killed at any write and resumed is given the post its reviewers
//     read, never the half-ingested or already revised one
//   · the `critique` check item; the registry write-back of the block and
//     critique/{reviews,dispositions}.json against the throwaway registry
//   · the review prompt's lenses and contract, the writer's critique phases
//   · a trial run's METHOD lens and trial summary (appended for a trial only), the
//     reviewer workspace's `experiment/` (allowed by the seam, text only, 2 MB)
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { test, expect } from "@playwright/test";

import {
  agentArgs,
  assertIsolatedWorkspace,
  classifyOutcome,
  parseAgyEnvelope,
  parseCodexEvents,
  parseEngineEnvelope,
  parseEnvelope,
  resolveEngineBin,
  REVIEW_POINTER,
  REVIEW_WORKSPACE,
  reviewerCommand,
  reviewerEnv,
  runReviewer,
} from "@/lib/agent/cliSeam";
import { copyExperimentText, EXPERIMENT_TEXT_BUDGET } from "@/lib/articles/agentSteps";
import {
  critiqueCheckItem,
  extractJsonObject,
  loadPanel,
  readCritiqueDetail,
  registryCritique,
  scrubHomePaths,
  validateDecision,
  validateDispositions,
  validatePanel,
  validateReview,
} from "@/lib/articles/critique";
import { revise } from "@/lib/articles/critiqueWriter";
import { approveRun, createRun, defaultDeps, driveRun, getRunDetail, resumeRun, reworkRun, type EngineDeps } from "@/lib/articles/engine";
import { buildPrompt, buildReviewPrompt, loadPromptFile, loadReviewPromptFile, type PromptTrial } from "@/lib/articles/prompt";
import { runCheck } from "@/lib/articles/checks";
import { diffClaims } from "@/lib/articles/critiqueWriter";
import { runDir } from "@/lib/articles/store";
import type { CritiqueDecisionRecord, CritiqueDetail, Review } from "@/lib/articles/types";

import { keepEnv } from "./_helpers";
import { ARTICLE_ENV, articleSandbox, killAtWrite, ROOT, treeText, type ArticleSandbox } from "./_articles";

keepEnv([...ARTICLE_ENV, "PROBE_FAKE_API_KEY", "PROBE_SECRET_THING"]);
test.describe.configure({ timeout: 180_000 });

let box: ArticleSandbox;
test.beforeEach(() => {
  box = articleSandbox();
});
test.afterEach(() => box.cleanup());

const deps = () => defaultDeps({ render: false });
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
const at = (id: string, rel: string) => path.join(runDir(id), ...rel.split("/"));
const json = <T>(id: string, rel: string) => JSON.parse(readFileSync(at(id, rel), "utf8")) as T;
const argvLog = () =>
  existsSync(path.join(box.dir, "argv.log"))
    ? readFileSync(path.join(box.dir, "argv.log"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { engine: string; argv: string[]; entries: string[]; credentialVars: string[] })
    : [];

async function toGate(text = "the token tax") {
  const run = await createRun({ topic: { kind: "free", text } }, deps());
  return driveRun(run.id, deps());
}

/* ── the seam: three engines ───────────────────────────────────────────── */

const call = { model: "m", effort: "high", cwd: "C:/ws", prompt: "ARTICLE-REVIEW …", timeoutMin: 25 };

test("argv: each engine's read-only fence", () => {
  // claude: the writer's fence, research and read only
  const c = reviewerCommand({ ...call, engine: "claude", model: "claude-opus-5-5" });
  expect(c.argv).toEqual(agentArgs({ model: "claude-opus-5-5", effort: "high", tools: ["WebSearch", "WebFetch", "Read"] }));
  expect(c.argv[c.argv.indexOf("--tools") + 1]).toBe("WebSearch,WebFetch,Read");
  expect(c.argv[c.argv.indexOf("--allowed-tools") + 1]).toBe("WebSearch,WebFetch,Read");
  expect(c.argv).toEqual(expect.arrayContaining(["--restricted", "--safe-mode", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"]));
  expect(c.argv.join(" ")).not.toMatch(/Write|Edit|Bash|bypassPermissions/);
  expect(c.stdin).toBe(call.prompt);

  // codex: read-only sandbox, live web search, the operator's config ignored, prompt on stdin
  const x = reviewerCommand({ ...call, engine: "codex", model: "gpt-6-astra" });
  expect(x.argv.slice(0, 6)).toEqual(["exec", "--json", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules"]);
  expect(x.argv[x.argv.indexOf("--sandbox") + 1]).toBe("read-only");
  expect(x.argv[x.argv.indexOf("-C") + 1]).toBe("C:/ws");
  expect(x.argv[x.argv.indexOf("-m") + 1]).toBe("gpt-6-astra");
  expect(x.argv).toEqual(expect.arrayContaining(['model_reasoning_effort="high"', 'web_search="live"']));
  expect(x.argv.at(-1)).toBe("-");
  expect(x.argv.join(" ")).not.toMatch(/dangerously|workspace-write|danger-full-access/);
  expect(x.stdin).toBe(call.prompt);
  expect(reviewerCommand({ ...call, engine: "codex", effort: "max" }).argv).toContain('model_reasoning_effort="xhigh"');

  // agy: the slug carries the effort, the prompt is a pointer, stdin closed empty
  const a = reviewerCommand({ ...call, engine: "agy", model: "gemini-3.8-flash" });
  expect(a.argv.slice(0, 2)).toEqual(["-p", REVIEW_POINTER]);
  expect(a.argv[a.argv.indexOf("--model") + 1]).toBe("gemini-3.8-flash-high");
  expect(a.argv).toEqual(expect.arrayContaining(["--output-format", "json", "--sandbox", "--disable-slash-commands", "--dangerously-skip-permissions"]));
  expect(a.argv[a.argv.indexOf("--print-timeout") + 1]).toBe("25m");
  expect(a.argv).not.toContain("--effort");
  expect(a.stdin).toBe("");
  expect(reviewerCommand({ ...call, engine: "agy", model: "gemini-3.8-flash", effort: "max" }).argv).toContain("gemini-3.8-flash-high");
  expect(reviewerCommand({ ...call, engine: "agy", model: "gemini-3.8-flash-medium" }).argv).toContain("gemini-3.8-flash-medium");

  // gemini 4 rides the same agy argv: the slug carries the effort
  expect(reviewerCommand({ ...call, engine: "agy", model: "gemini-4-argon", effort: "high" }).argv).toContain("gemini-4-argon-high");
});

test("environment: a reviewer sees no credential-named variable and no metered key", () => {
  const env = reviewerEnv("codex", { PATH: "/bin", ANTHROPIC_API_KEY: "sk", PROBE_FAKE_API_KEY: "x", PROBE_SECRET_THING: "y", GH_TOKEN: "z", HOME: "/h" } as unknown as NodeJS.ProcessEnv);
  expect(Object.keys(env).sort()).toEqual(["HOME", "PATH"]);
});

test("binaries: an override wins; a CLI that is not installed is unavailable, by name", () => {
  expect(resolveEngineBin("codex", { ARTICLES_CODEX_BIN: "node|x.mjs|--as=codex" })).toEqual([process.execPath, "x.mjs", "--as=codex"]);
  let msg = "";
  try {
    resolveEngineBin("codex", { PATH: "" });
  } catch (e) {
    msg = (e as Error).message;
  }
  expect(msg).toMatch(/codex.*CLI was not found.*ARTICLES_CODEX_BIN/);
  expect(classifyOutcome({ final: "", errors: [msg], turns: 0 }, { exit: null, timedOut: false })).toBe("unavailable");
});

test("envelopes: each engine's success, a 402 and a usage limit", () => {
  const review = '{"verdict":"publish","summary":"s","findings":[]}';
  const outcome = (p: ReturnType<typeof parseEnvelope>, exit: number) => classifyOutcome(p, { exit, timedOut: false });

  // claude
  const c = parseEngineEnvelope("claude", JSON.stringify({ subtype: "success", result: review, num_turns: 4, total_cost_usd: 0.42 }));
  expect(c).toMatchObject({ final: review, turns: 4, costUsd: 0.42 });
  expect(outcome(c, 0)).toBe("completed");
  expect(outcome(parseEnvelope(JSON.stringify({ subtype: "error_during_execution", is_error: true, result: "API Error: 402 Payment Required" })), 1)).toBe("unavailable");
  expect(outcome(parseEnvelope(JSON.stringify({ subtype: "error_during_execution", is_error: true, result: "Claude AI usage limit reached" })), 1)).toBe("seat-limit");

  // codex: JSONL events, the last agent_message is final, no cost
  const x = parseCodexEvents(
    [
      { type: "thread.started" },
      { type: "item.completed", item: { type: "agent_message", text: "I'll check." } },
      { type: "item.completed", item: { type: "web_search", query: "q" } },
      { type: "item.completed", item: { type: "agent_message", text: review } },
      { type: "turn.completed", usage: {} },
    ]
      .map((l) => JSON.stringify(l))
      .join("\n"),
  );
  expect(x).toEqual({ final: review, errors: [], turns: 1 });
  expect(outcome(x, 0)).toBe("completed");
  const unsupported = parseCodexEvents(`${JSON.stringify({ type: "error", message: "The 'gpt-6.1-astra' model is not supported when using Codex with a ChatGPT account." })}\n${JSON.stringify({ type: "turn.failed", error: { message: "x" } })}`);
  expect(outcome(unsupported, 1)).toBe("unavailable");
  expect(outcome(parseCodexEvents(JSON.stringify({ type: "error", message: "You've hit your usage limit." })), 1)).toBe("seat-limit");
  expect(parseCodexEvents(`${JSON.stringify({ type: "error", message: "Reconnecting... 1/5" })}\n${JSON.stringify({ type: "turn.completed" })}`).errors, "a reconnect notice is not an error").toEqual([]);
  expect(outcome(parseCodexEvents(""), 0)).toBe("errored");

  // agy: status is the verdict; a denied tool with nothing said is an error
  expect(parseAgyEnvelope(JSON.stringify({ status: "SUCCESS", response: review, num_turns: 1 }))).toEqual({ final: review, errors: [], turns: 1 });
  const denied = parseAgyEnvelope(JSON.stringify({ status: "SUCCESS", response: "", num_turns: 1, denied_actions: [{ action: "read_url" }] }));
  expect(denied.errors[0]).toMatch(/denied: read_url/);
  expect(outcome(denied, 0)).toBe("errored");
  expect(outcome(parseAgyEnvelope(JSON.stringify({ status: "ERROR", error: "RESOURCE_EXHAUSTED: quota exceeded" })), 0)).toBe("seat-limit");
  expect(parseAgyEnvelope("banner\n").errors).toEqual(["no JSON envelope on stdout"]);


  // outcomes in order: a timeout is a timeout whatever the envelope says
  expect(classifyOutcome(parseAgyEnvelope(JSON.stringify({ status: "ERROR", error: "RESOURCE_EXHAUSTED: quota exceeded" })), { exit: 1, timedOut: true })).toBe("timed-out");
});

test("a hung reviewer is killed at its timeout, through the real seam", async () => {
  const ws = path.join(box.dir, "ws");
  mkdirSync(path.join(ws, "post"), { recursive: true });
  writeFileSync(path.join(ws, "sources.json"), "[]");
  writeFileSync(path.join(ws, "REVIEW.md"), "ARTICLE-REVIEW\nREVIEWER: gpt\nROUND: 1\n");
  process.env.STUB_REVIEWERS = "gpt=hang";
  const t0 = Date.now();
  const r = await runReviewer({ engine: "codex", cwd: ws, prompt: "ARTICLE-REVIEW\nREVIEWER: gpt\nROUND: 1\n", model: "m", effort: "high", timeoutMin: 0.05 });
  expect(r.outcome).toBe("timed-out");
  expect(Date.now() - t0).toBeLessThan(30_000);
  // and a workspace that holds anything else is refused before a spawn
  mkdirSync(path.join(ws, "inputs"));
  expect(() => runReviewer({ engine: "codex", cwd: ws, prompt: "x", model: "m", effort: "high", timeoutMin: 1 })).toThrow(/only post\/ and sources\.json and REVIEW\.md/);
});

/* ── the schemas ──────────────────────────────────────────────────────── */

const spec = { id: "gpt", model: "gpt-6-astra", effort: "high" as const };
const finding = (over: Record<string, unknown> = {}) => ({ id: "f1", kind: "factual", severity: "blocker", location: "Section 2", claim: "c", evidence: ["https://example.org/a"], suggestion: "s", ...over });

test("schema: a review is held to the contract; the panel says who reviewed", () => {
  const ok = validateReview(`Here it is:\n\`\`\`json\n${JSON.stringify({ reviewer: "someone-else", verdict: "revise", summary: "s", findings: [finding({ evidence: ["https://example.org/a", "not a url", "ftp://x.org/y"] })] })}\n\`\`\``, spec);
  expect(ok.review).toMatchObject({ reviewer: "gpt", model: "gpt-6-astra", effort: "high", verdict: "revise" });
  expect(ok.review.findings[0].evidence).toEqual(["https://example.org/a"]);
  expect(ok.dropped).toBe(2);
  expect(validateReview(JSON.stringify({ verdict: "publish", summary: "s", findings: [] }), spec).review.findings).toEqual([]);

  const bad = (body: unknown) => () => validateReview(typeof body === "string" ? body : JSON.stringify(body), spec);
  expect(bad("Looks great, ship it!")).toThrow(/no JSON object/);
  expect(bad({ verdict: "maybe", summary: "s", findings: [] })).toThrow(/verdict must be one of publish, revise, rework/);
  expect(bad({ verdict: "publish", summary: "", findings: [] })).toThrow(/summary/);
  expect(bad({ verdict: "publish", summary: "s" })).toThrow(/findings must be an array/);
  expect(bad({ verdict: "revise", summary: "s", findings: [finding({ kind: "opinion" })] })).toThrow(/kind must be one of/);
  expect(bad({ verdict: "revise", summary: "s", findings: [finding({ severity: "huge" })] })).toThrow(/severity/);
  expect(bad({ verdict: "revise", summary: "s", findings: [finding(), finding()] })).toThrow(/"f1" repeats/);
  expect(bad({ verdict: "revise", summary: "s", findings: [finding({ claim: " " })] })).toThrow(/claim is empty/);

  // a reviewer quoting its workspace path does not carry a home path into the registry
  expect(scrubHomePaths("see C:\\Users\\someone\\AppData\\Local\\Temp\\ws\\post\\post.md and /home/al/x/y")).toBe("see ~/AppData\\Local\\Temp\\ws\\post\\post.md and ~/x/y");
  expect(validateReview(JSON.stringify({ verdict: "publish", summary: "read C:/Users/someone/ws/post.md", findings: [] }), spec).review.summary).toBe("read ~/ws/post.md");
  // the same profile as a Windows shell spells it: lower-case drive, Git Bash, WSL
  expect(scrubHomePaths("c:\\users\\someone\\ws and /c/Users/someone/AppData/x and /mnt/d/Users/al/y")).toBe("~/ws and ~/AppData/x and ~/y");
  expect(scrubHomePaths("posts/c/Users-guide/x and https://h.example/c/Users/z/")).toBe("posts/c/Users-guide/x and https://h.example/c/Users/z/");
  expect(() => extractJsonObject("[1,2]")).toThrow();
});

const reviewsOf = (): Review[] => [
  { reviewer: "opus", model: "m", effort: "high", verdict: "revise", summary: "s", findings: [finding() as Review["findings"][number], finding({ id: "f2", severity: "minor", kind: "format" }) as Review["findings"][number]] },
  { reviewer: "gpt", model: "m", effort: "high", verdict: "publish", summary: "s", findings: [] },
];

test("schema: every finding exactly one disposition with a reason; the decision is a closed word", () => {
  const good = [
    { reviewer: "opus", findingId: "f1", disposition: "accepted", reason: "r", action: "a", round: 9, extra: true },
    { reviewer: "opus", findingId: "f2", disposition: "rejected", reason: "r", action: "  " },
  ];
  expect(validateDispositions(good, reviewsOf())).toEqual([
    { reviewer: "opus", findingId: "f1", disposition: "accepted", reason: "r", action: "a" },
    { reviewer: "opus", findingId: "f2", disposition: "rejected", reason: "r" },
  ]);
  expect(() => validateDispositions([good[0]], reviewsOf())).toThrow(/opus\/f2 has no disposition/);
  expect(() => validateDispositions([...good, good[1]], reviewsOf())).toThrow(/opus\/f2 has 2 dispositions/);
  expect(() => validateDispositions([good[0], { ...good[1], reason: "" }], reviewsOf())).toThrow(/empty reason/);
  expect(() => validateDispositions([...good, { reviewer: "gpt", findingId: "f9", disposition: "accepted", reason: "r" }], reviewsOf())).toThrow(/gpt\/f9, which no review in this round holds/);
  expect(() => validateDispositions([good[0], { ...good[1], disposition: "ignored" }], reviewsOf())).toThrow(/disposition must be one of accepted, rejected, deferred/);
  expect(() => validateDispositions({}, reviewsOf())).toThrow(/must be an array/);

  expect(validateDecision({ decision: "research", rationale: "why" }, 1, false)).toEqual({ round: 1, decision: "research", rationale: "why" });
  expect(() => validateDecision({ decision: "research", rationale: "why" }, 2, true)).toThrow(/keep, rewrite \(this is the last round\)/);
  expect(() => validateDecision({ decision: "keep", rationale: "" }, 1, false)).toThrow(/rationale is empty/);
  expect(() => validateDecision({ decision: "ship" }, 1, false)).toThrow(/decision must be one of/);
});

test("panel: the operator's four reviewers, and a malformed panel is refused by name", async () => {
  const p = await loadPanel(ROOT, {});
  expect(p.reviewers.map((r) => `${r.id}:${r.engine}:${r.model}@${r.effort}/${r.timeoutMin}`)).toEqual([
    "opus:claude:claude-opus-5-5@xhigh/25",
    "gemini4:agy:gemini-4-argon@medium/35",
    "gemini:agy:gemini-3.8-flash@high/14",
    "gpt:codex:gpt-6-astra@high/25",
  ]);
  expect(p).toMatchObject({ maxCritiqueRounds: 2, minCompleted: 2 });
  const one = { id: "a", engine: "claude", model: "m", effort: "high" };
  expect(() => validatePanel({ reviewers: [one, { ...one }] })).toThrow(/"a" repeats/);
  expect(() => validatePanel({ reviewers: [one, { ...one, id: "b", engine: "gemini" }] })).toThrow(/engine must be one of claude, codex, agy/);
  expect(() => validatePanel({ minCompleted: 1, reviewers: [one, { ...one, id: "b" }] })).toThrow(/minCompleted must be an integer ≥ 2/);
  expect(() => validatePanel({ maxCritiqueRounds: 3, reviewers: [one, { ...one, id: "b" }] })).toThrow(/maxCritiqueRounds/);
  expect(validatePanel({ reviewers: [one, { ...one, id: "b" }] }).reviewers[0].timeoutMin).toBe(25);
});

/* ── the flow ─────────────────────────────────────────────────────────── */

test("flow: keep after round 1 — four reviewers in parallel, the writer answers every finding, the check item passes", async () => {
  process.env.STUB_AGENT_ARGV_LOG = path.join(box.dir, "argv.log");
  const run = await toGate();
  expect(run.status, run.error).toBe("awaiting-approval");
  expect(run.critique).toMatchObject({ rounds: 1, decision: "keep", findings: { total: 8, accepted: 4, rejected: 4, deferred: 0 } });
  expect(run.critique?.reviewers.map((r) => `${r.id}:${r.engine}:${r.outcome}`)).toEqual(["opus:claude:completed", "gemini4:agy:completed", "gemini:agy:completed", "gpt:codex:completed"]);
  expect(run.critique?.reviewers.every((r) => r.costUsd === undefined), "the stubs report no cost, so none is recorded").toBe(true);
  for (const id of ["opus", "gemini4", "gemini", "gpt"]) expect(existsSync(at(run.id, `critique/round-1/reviews/${id}.json`)), id).toBe(true);
  expect(json(run.id, "critique/round-1/decision.json")).toMatchObject({ round: 1, decision: "keep" });
  expect(existsSync(at(run.id, "critique/round-1/revised.json"))).toBe(false);
  expect(existsSync(at(run.id, "critique/round-2"))).toBe(false);
  // the writer's answer is the draft's model, with no web
  const writer = json<{ turn: string; outcome: string }>(run.id, "agent/critique-r1-writer.json");
  expect(writer).toMatchObject({ turn: "article-critique-writer", outcome: "completed" });
  const prompt = readFileSync(at(run.id, "agent/critique-r1-writer-prompt.md"), "utf8");
  expect(prompt).toContain("ARTICLE-PHASE: critique");
  expect(prompt).toContain("A hook, a content preview, a through-line");
  // every reviewer saw only its read-only workspace, and no credential
  for (const s of argvLog().filter((l) => !l.entries.includes("inputs"))) {
    expect(s.entries).toEqual(["REVIEW.md", "post", "sources.json"]);
    expect(s.credentialVars, `${s.engine} saw a credential-named variable`).toEqual([]);
  }
  // the reviewers' prompt inlines the standard and the post
  const rp = readFileSync(at(run.id, "critique/round-1/prompts/gemini.md"), "utf8");
  expect(rp).toMatch(/^ARTICLE-REVIEW\nREVIEWER: gemini \(gemini-3\.8-flash, effort high\)\nROUND: 1 of at most 2/);
  expect(rp).toContain("Third person, impersonal, varied rhythm.");
  expect(rp).toContain("# A stub post about tokens");
  // the check's critique item
  const item = (await getRunDetail(run.id)).check?.items.find((i) => i.id === "critique");
  expect(item).toMatchObject({ status: "pass", dimension: "truth", value: "r1 4/4; 4 blocker factual" });
});

test("flow: rewrite then keep — round 2 reviews the revised post", async () => {
  process.env.STUB_CRITIQUE_DECISIONS = "rewrite,keep";
  const run = await toGate();
  expect(run.status, run.error).toBe("awaiting-approval");
  expect(run.critique).toMatchObject({ rounds: 2, decision: "keep" });
  expect(json(run.id, "critique/round-1/revised.json")).toMatchObject({ research: false });
  expect(existsSync(at(run.id, "critique/round-1/researched.json"))).toBe(false);
  expect(readFileSync(at(run.id, "post/post.md"), "utf8")).toContain("The price was revised after review round 1 [2].");
  // round 2 reviewed the REVISED post
  expect(readFileSync(at(run.id, "critique/round-2/prompts/opus.md"), "utf8")).toContain("The price was revised after review round 1 [2].");
  expect(json<{ findings: unknown[] }>(run.id, "critique/round-2/reviews/gpt.json").findings).toHaveLength(1);
  // 4 x 2 round-1 findings + 4 x 1 round-2 findings, every one answered
  expect(run.critique?.findings.total).toBe(12);
  // the draft's patches survive a critique rewrite
  expect((await getRunDetail(run.id)).patches.map((p) => p.id)).toEqual(["p1", "p2"]);
});

test("flow: research then rewrite — new sources keep the old numbers; a last-round rewrite is final", async () => {
  process.env.STUB_AGENT_ARGV_LOG = path.join(box.dir, "argv.log");
  process.env.STUB_CRITIQUE_DECISIONS = "research,rewrite";
  const run = await toGate();
  expect(run.status, run.error).toBe("awaiting-approval");
  expect(json(run.id, "critique/round-1/researched.json")).toMatchObject({ sources: 9, added: 1 });
  expect(json(run.id, "critique/round-1/revised.json")).toMatchObject({ research: true });
  expect(json<{ n: number }[]>(run.id, "sources.json").map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(readFileSync(at(run.id, "post/post.md"), "utf8")).toContain("[9]");
  expect(json(run.id, "agent/critique-r1-research.json")).toMatchObject({ turn: "article-research", outcome: "completed" });
  // the research turn has web tools; the rewrite does not
  const writer = argvLog().filter((l) => l.entries.includes("inputs"));
  const tools = writer.map((l) => l.argv[l.argv.indexOf("--tools") + 1]);
  expect(tools).toEqual(["WebSearch,WebFetch,Read,Write,Edit", "Read,Write,Edit", "Read,Write,Edit", "Read,Write,Edit", "WebSearch,WebFetch,Read,Write,Edit", "Read,Write,Edit", "Read,Write,Edit", "Read,Write,Edit"]);
  // round 2 decided rewrite: the post is rewritten once more and NOT reviewed again
  expect(run.critique).toMatchObject({ rounds: 2, decision: "rewrite" });
  expect(json(run.id, "critique/round-2/revised.json")).toMatchObject({ research: false });
  expect(existsSync(at(run.id, "critique/round-3"))).toBe(false);
  expect(readFileSync(at(run.id, "post/post.md"), "utf8")).toContain("revised after review round 2");
});

test("flow: a claim the critique research drops or rewords is named in researched.json and at the gate", async () => {
  process.env.STUB_CRITIQUE_DECISIONS = "research,rewrite";
  process.env.STUB_RESEARCH = "dropclaim";
  const run = await toGate();
  expect(run.status, run.error).toBe("awaiting-approval");
  const researched = json<{ dropped: { text: string; source: number }[]; rewritten: { from: { text: string }; to: { text: string } }[] }>(run.id, "critique/round-1/researched.json");
  expect(researched.dropped).toHaveLength(1);
  expect(researched.dropped[0].source).toBe(2);
  expect(researched.rewritten).toHaveLength(1);
  expect(researched.rewritten[0].to.text).toContain("as measured today");
  const report = await runCheck(runDir(run.id), { render: false });
  const item = report.items.find((i) => i.id === "critique-research-claims");
  expect(item?.value).toBe("1 dropped, 1 rewritten");
  expect(item?.detail?.join(" | ")).toContain(researched.dropped[0].text);
  expect(item?.detail?.join(" | ")).toContain(researched.rewritten[0].from.text);
});

test("diffClaims: a reworded claim pairs with its source; the unpaired are dropped; an identical set changes nothing", () => {
  const a = { text: "one", source: 1 };
  const b = { text: "two", source: 2 };
  const c = { text: "three", source: 3 };
  expect(diffClaims([a, b, c], [a, b, c])).toEqual({ dropped: [], rewritten: [] });
  expect(diffClaims([a, b, c], [a, { text: "two, reworded", source: 2 }])).toEqual({ dropped: [c], rewritten: [{ from: b, to: { text: "two, reworded", source: 2 } }] });
  expect(diffClaims([a], [a, b])).toEqual({ dropped: [], rewritten: [] });
});

test("flow: a critique research that renumbers the sources fails the step by name", async () => {
  process.env.STUB_CRITIQUE_DECISIONS = "research";
  process.env.STUB_RESEARCH = "renumber";
  const run = await toGate();
  expect(run.status).toBe("failed");
  expect(run.error).toMatch(/^critique: round 1 research: out\/sources\.json dropped or renumbered \[1\]/);
  expect(json<unknown[]>(run.id, "sources.json"), "the run's sources are untouched").toHaveLength(8);
});

test("flow: one reviewer unavailable — recorded with its error, the run continues", async () => {
  process.env.STUB_REVIEWERS = "gemini4=unavailable";
  const run = await toGate();
  expect(run.status, run.error).toBe("awaiting-approval");
  const gem4 = run.critique?.reviewers.find((r) => r.id === "gemini4");
  expect(gem4).toMatchObject({ outcome: "unavailable", engine: "agy" });
  expect(gem4?.error).toMatch(/402 Payment Required/);
  expect(existsSync(at(run.id, "critique/round-1/reviews/gemini4.json"))).toBe(false);
  expect(json(run.id, "critique/round-1/receipts/gemini4.json")).toMatchObject({ outcome: "unavailable", attempts: 1 });
  expect(run.critique?.findings.total).toBe(6);
});

test("flow: two of a three-reviewer panel unavailable is critique-quorum, before the check", async () => {
  const panel = path.join(box.dir, "panel.json");
  writeFileSync(
    panel,
    JSON.stringify({
      reviewers: [
        { id: "opus", engine: "claude", model: "claude-opus-5-5", effort: "high" },
        { id: "gemini4", engine: "agy", model: "gemini-4-argon", effort: "high" },
        { id: "gpt", engine: "codex", model: "gpt-6-astra", effort: "high" },
      ],
    }),
  );
  process.env.ARTICLES_REVIEWERS_FILE = panel;
  process.env.STUB_REVIEWERS = "gemini4=unavailable,gpt=seat";
  const run = await toGate();
  expect(run.status).toBe("failed");
  expect(run.error).toMatch(/^critique: critique-quorum: round 1: 1 of 3 reviewers completed, 2 needed \(gemini4 unavailable: .*402.*; gpt seat-limit: You've hit your usage limit\.\)$/);
  expect(run.steps.find((s) => s.name === "critique")?.status).toBe("failed");
  expect(run.steps.some((s) => s.name === "check"), "the check never ran").toBe(false);
  expect(existsSync(at(run.id, "critique/round-1/closed.json"))).toBe(false);
  expect(existsSync(at(run.id, "critique/round-1/decision.json")), "no writer turn without quorum").toBe(false);
  expect(run.critique?.reviewers.map((r) => r.outcome)).toEqual(["completed", "unavailable", "seat-limit"]);
});

test("resume inside the critique: a reviewer whose review exists never runs again", async () => {
  process.env.STUB_AGENT_ARGV_LOG = path.join(box.dir, "argv.log");
  process.env.STUB_REVIEWERS = "gemini4=unavailable,gemini=unavailable,gpt=unavailable";
  const failed = await toGate();
  expect(failed.error).toMatch(/critique-quorum/);
  const before = argvLog().filter((l) => !l.entries.includes("inputs"));
  expect(before.map((l) => l.engine).sort()).toEqual(["agy", "agy", "claude", "codex"]);

  delete process.env.STUB_REVIEWERS;
  const resumed = await resumeRun(failed.id);
  expect(resumed.status).toBe("critiquing");
  expect(resumed.error).toBeUndefined();
  const done = await driveRun(failed.id, deps());
  expect(done.status, done.error).toBe("awaiting-approval");
  const after = argvLog().filter((l) => !l.entries.includes("inputs")).slice(before.length);
  expect(after.map((l) => l.engine).sort(), "opus (claude) completed before and is not re-run").toEqual(["agy", "agy", "codex"]);
  expect(done.critique?.reviewers.every((r) => r.outcome === "completed")).toBe(true);
  // the research, outline and draft were not re-run either
  expect(argvLog().filter((l) => l.entries.includes("inputs"))).toHaveLength(3 + 1);
});

test("a writer answer that drops one reviewer whole is completed on its retry, from its own seeded files", async () => {
  // 2026-10-18, eval-harness: the writer answered opus, gpt and gemini and none of gemini4's 12
  // findings, twice, starting over each time. The prompt now lists every review's finding ids,
  // counted by code, and the retry starts from the previous answer.
  process.env.STUB_DISPOSITIONS = "dropone";
  const run = await toGate();
  delete process.env.STUB_DISPOSITIONS;
  expect(run.status, run.error).toBe("awaiting-approval");
  expect(json(run.id, "agent/critique-r1-writer.json")).toMatchObject({ attempts: 2 });
  const prompt = readFileSync(at(run.id, "agent/critique-r1-writer-prompt.md"), "utf8");
  expect(prompt).toContain("THE FINDINGS TO ANSWER, counted by code from inputs/reviews/");
  const reviewers = readdirSync(at(run.id, "critique/round-1/reviews")).map((f) => f.replace(/\.json$/, ""));
  for (const r of reviewers) expect(prompt, `the list names ${r}`).toContain(`\`${r}\` (inputs/reviews/${r}.json)`);
  const answered = new Set(json<{ reviewer: string }[]>(run.id, "critique/round-1/dispositions.json").map((d) => d.reviewer));
  expect([...answered].sort(), "every reviewer answered after the retry").toEqual([...reviewers].sort());
});

test("resume inside the critique: an invalid writer answer is retried once, then fails; resume reruns no reviewer", async () => {
  process.env.STUB_AGENT_ARGV_LOG = path.join(box.dir, "argv.log");
  process.env.STUB_DISPOSITIONS = "bad";
  const failed = await toGate();
  expect(failed.status).toBe("failed");
  expect(failed.error).toMatch(/^critique: round 1 writer: dispositions: .*empty reason.*has no disposition/);
  expect(json(failed.id, "agent/critique-r1-writer.json")).toMatchObject({ attempts: 2 });
  expect(existsSync(at(failed.id, "agent/critique-r1-writer-out/dispositions.json")), "the bad answer is kept").toBe(true);
  expect(existsSync(at(failed.id, "critique/round-1/closed.json"))).toBe(true);
  const reviewersBefore = argvLog().filter((l) => !l.entries.includes("inputs")).length;

  delete process.env.STUB_DISPOSITIONS;
  await resumeRun(failed.id);
  const done = await driveRun(failed.id, deps());
  expect(done.status, done.error).toBe("awaiting-approval");
  expect(argvLog().filter((l) => !l.entries.includes("inputs")).length, "a closed round runs no reviewer").toBe(reviewersBefore);
});

/* ── a revision that was interrupted ──────────────────────────────────── */

/** Deps that note the post each reviewer and each revision turn was given. */
function watched() {
  const reviewed: Record<string, string>[] = [];
  const revised: Record<string, string>[] = [];
  const real = deps();
  const d: EngineDeps = {
    ...real,
    runReviewer: (c) => (reviewed.push(treeText(path.join(c.cwd, "post"))), real.runReviewer(c)),
    runAgent: (i) => (/ARTICLE-PHASE: revise$/m.test(i.prompt) && revised.push(treeText(path.join(i.cwd, "inputs", "post"))), real.runAgent(i)),
  };
  return { deps: d, reviewed, revised };
}

test("resume inside a revision: the writer is given the post the reviewers read, and a rework takes the kept copy with its round", async () => {
  process.env.STUB_CRITIQUE_DECISIONS = "rewrite,keep";
  const w = watched();
  const { id } = await createRun({ topic: { kind: "free", text: "the token tax" } }, w.deps);
  const { killed } = await killAtWrite(runDir(id), (c) => c.includes("round-1/revised.json"), () => driveRun(id, w.deps));
  expect(killed).toBe(true);
  expect(readFileSync(at(id, "post/post.md"), "utf8"), "the revision was in place when the drive died").toContain("revised after review round 1");
  expect(w.reviewed[0]["post.md"]).not.toContain("revised after review round 1");

  await resumeRun(id);
  const done = await driveRun(id, w.deps);
  expect(done.status, done.error).toBe("awaiting-approval");
  expect(w.revised).toHaveLength(2);
  expect(w.revised[1], "the resumed writer's post").toEqual(w.reviewed[0]);

  // a rework moves the round, copy included; the next critique keeps its own
  await reworkRun(id, "tighten the opening", w.deps);
  expect(existsSync(at(id, "critique/round-1"))).toBe(false);
  expect(treeText(at(id, "rework/1/before/critique/round-1/reviewed/post"))).toEqual(w.reviewed[0]);
  w.reviewed.length = 0;
  const again = await driveRun(id, w.deps);
  expect(again.status, again.error).toBe("awaiting-approval");
  expect(w.revised).toHaveLength(3);
  expect(w.revised[2]).toEqual(w.reviewed[0]);
});

/** A run whose round 1 is reviewed and decided and whose revision has not begun. */
async function decided(decision: "rewrite" | "research") {
  process.env.STUB_CRITIQUE_DECISIONS = decision;
  const real = deps();
  const run = await createRun({ topic: { kind: "free", text: "the token tax" } }, real);
  const { killed } = await killAtWrite(runDir(run.id), (c) => /critique-r1-(revise|research)-prompt|round-1\/reviewed/.test(c), () => driveRun(run.id, real));
  expect(killed).toBe(true);
  expect(json(run.id, "critique/round-1/decision.json")).toMatchObject({ decision });
  const panel = await loadPanel(ROOT, {});
  const d = json<CritiqueDecisionRecord>(run.id, "critique/round-1/decision.json");
  return { id: run.id, revise: (over: EngineDeps) => revise(run.id, 1, panel, d, over) };
}

for (const decision of ["rewrite", "research"] as const) {
  test(`a revision (${decision}) killed before EVERY write, then resumed: every writer turn gets the reviewed post`, async () => {
    const run = await decided(decision);
    const dir = runDir(run.id);
    const seed = path.join(box.dir, "seed");
    cpSync(dir, seed, { recursive: true });
    const want = treeText(path.join(seed, "post"));
    const given: { post: Record<string, string>; sources: number }[] = [];
    const real = deps();
    const d: EngineDeps = {
      ...real,
      runAgent: (i) => {
        given.push({ post: treeText(path.join(i.cwd, "inputs", "post")), sources: (JSON.parse(readFileSync(path.join(i.cwd, "inputs", "sources.json"), "utf8")) as unknown[]).length });
        return real.runAgent(i);
      },
    };
    const whole = await killAtWrite(dir, () => false, () => run.revise(d));
    const turns = decision === "research" ? 2 : 1;
    expect(given, "an uninterrupted revision's turns").toHaveLength(turns);
    // sources.json is NOT kept back: the rewrite reads what the re-research just wrote
    expect(given[turns - 1].sources).toBe(decision === "research" ? 9 : 8);

    const K = whole.made.length;
    const differ: string[] = [];
    for (let k = 1; k <= K; k++) {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      cpSync(seed, dir, { recursive: true });
      expect((await killAtWrite(dir, (_, n) => n === k, () => run.revise(d))).killed, `k=${k} must actually kill`).toBe(true);
      given.length = 0;
      await run.revise(d);
      expect(given.length, `k=${k}: a resumed revision runs at least its rewrite`).toBeGreaterThan(0);
      if (given.some((g) => JSON.stringify(g.post) !== JSON.stringify(want))) differ.push(`${k}: ${whole.made[k - 1]}`);
      expect(existsSync(at(run.id, "critique/round-1/reviewed.partial")), `k=${k}: a half-taken copy is left`).toBe(false);
    }
    console.log(`[critique] ${decision}: stop points K=${K}, the resumed writer's post differs at ${differ.length}`);
    expect(differ).toEqual([]);
  });
}

test("a revision is refused, with no turn and no copy, when post/ is not the post the reviewers read", async () => {
  const run = await decided("rewrite");
  const turns: string[] = [];
  const d: EngineDeps = { ...deps(), runAgent: (i) => (turns.push(i.prompt), deps().runAgent(i)) };
  const refused = async (why: RegExp) => {
    await expect(run.revise(d)).rejects.toThrow(why);
    expect(turns).toEqual([]);
    expect(readdirSync(at(run.id, "critique/round-1")).filter((n) => n.startsWith("reviewed"))).toEqual([]);
  };
  const md = readFileSync(at(run.id, "post/post.md"), "utf8");
  writeFileSync(at(run.id, "post/post.md"), " \n");
  await refused(/post\/post\.md is missing or empty/);
  rmSync(at(run.id, "post"), { recursive: true });
  await refused(/post\/post\.md is missing or empty/);

  // a run an older build left between the new post and revised.json: that build kept no copy, but
  // its revise receipt is there and the text is not the one in the reviewers' prompts
  mkdirSync(at(run.id, "post"));
  writeFileSync(at(run.id, "post/index.html"), "<p>x</p>");
  writeFileSync(at(run.id, "post/post.md"), `${md}\nRevised.\n`);
  writeFileSync(at(run.id, "agent/critique-r1-revise.json"), JSON.stringify({ outcome: "completed" }));
  await refused(/post\/post\.md is not the post round 1's reviewers read.*critique\/round-1\/revised\.json/);

  // the same receipt over the post the reviewers did read (its answer was refused): revised
  writeFileSync(at(run.id, "post/post.md"), md);
  await run.revise(d);
  expect(turns).toHaveLength(1);
});

test("a malformed review gets one retry; twice malformed is errored; a reviewer's write is recorded", async () => {
  process.env.STUB_REVIEWERS = "gemini=garbage-once,gpt=garbage,opus=write";
  const run = await toGate();
  expect(run.status, run.error).toBe("awaiting-approval");
  expect(json(run.id, "critique/round-1/receipts/gemini.json")).toMatchObject({ outcome: "completed", attempts: 2 });
  expect(json(run.id, "critique/round-1/receipts/gpt.json")).toMatchObject({ outcome: "errored", attempts: 2, errors: [expect.stringMatching(/^malformed review twice: the final message holds no JSON object/)] });
  expect(json(run.id, "critique/round-1/receipts/opus.json")).toMatchObject({ outcome: "completed", wrote: ["notes.txt"] });
  expect(json(run.id, "critique/round-1/receipts/gemini4.json")).toMatchObject({ outcome: "completed", attempts: 1, dropped: 1 });
});

test("a reviewer whose retry throws keeps on its receipt what its first attempt spent", async () => {
  // gpt (codex) answers garbage for $0.5, then its retry fails before it can answer at all
  let codexCalls = 0;
  const d = defaultDeps({
    render: false,
    runReviewer: async (c) => {
      if (c.engine !== "codex") return runReviewer(c);
      codexCalls++;
      if (codexCalls === 1) return { outcome: "completed", final: "not a review", turns: 1, costUsd: 0.5, durationMs: 1, exitCode: 0, errors: [] };
      throw new Error("the workspace went away");
    },
  });
  const created = await createRun({ topic: { kind: "free", text: "the token tax" } }, d);
  const run = await driveRun(created.id, d);
  expect(run.status, run.error).toBe("awaiting-approval");
  expect(json(run.id, "critique/round-1/receipts/gpt.json")).toMatchObject({ outcome: "errored", attempts: 2, costUsd: 0.5, errors: ["the workspace went away"] });
  expect(run.critique?.reviewers.find((r) => r.id === "gpt")).toMatchObject({ outcome: "errored", costUsd: 0.5 });
});

/* ── the check item and the registry ─────────────────────────────────── */

test("check item: quorum in every round and every blocker factual answered", () => {
  const detail = (over: Partial<CritiqueDetail["rounds"][number]> = {}): CritiqueDetail => ({
    reviewers: [],
    maxRounds: 2,
    minCompleted: 2,
    rounds: [
      {
        round: 1,
        closed: true,
        receipts: ["a", "b"].map((id) => ({ id, engine: "claude", model: "m", effort: "high", outcome: "completed", round: 1, attempts: 1, turns: 1, durationMs: 1, errors: [] })),
        reviews: reviewsOf().map((r, i) => ({ ...r, reviewer: ["a", "b"][i] })),
        dispositions: [
          { reviewer: "a", findingId: "f1", disposition: "rejected", reason: "the page says otherwise" },
          { reviewer: "a", findingId: "f2", disposition: "accepted", reason: "r" },
        ],
        ...over,
      },
    ],
  });
  expect(critiqueCheckItem(detail())).toMatchObject({ id: "critique", status: "pass", value: "r1 2/0; 1 blocker factual" });
  expect(critiqueCheckItem(detail({ dispositions: [] }))).toMatchObject({ status: "fail", detail: ["round 1: blocker factual a/f1 has no disposition with a reason"] });
  const short = detail();
  short.rounds[0].reviews.pop();
  expect(critiqueCheckItem(short)).toMatchObject({ status: "fail", detail: [expect.stringMatching(/round 1: 1 of 0 reviewers completed/)] });
  // A crash after a review file landed but before its receipt: the round closed on the reviews.
  const crashed = detail();
  crashed.rounds[0].receipts.pop();
  expect(critiqueCheckItem(crashed)).toMatchObject({ status: "pass", value: "r1 2/0; 1 blocker factual" });
  expect(critiqueCheckItem(undefined)).toMatchObject({ status: "fail", value: "no critique record" });
});

test("write-back: publication.json `critique` and critique/{reviews,dispositions}.json, every round flattened", async () => {
  process.env.STUB_GH_LOG = path.join(box.dir, "gh.log");
  process.env.STUB_REVIEWERS = "gemini4=unavailable";
  process.env.STUB_CRITIQUE_DECISIONS = "rewrite,keep";
  process.env.STUB_AGENT_COST = "0.5";
  const run = await toGate();
  expect(run.status, run.error).toBe("awaiting-approval");
  await approveRun(run.id, []);
  const landed = await driveRun(run.id, deps());
  expect(landed.status, landed.error).toBe("landed");

  const ref = "refs/heads/article/a-stub-post-about-tokens";
  const base = "publications/a-stub-post-about-tokens";
  const pub = JSON.parse(git(box.origin, "show", `${ref}:${base}/publication.json`));
  const reviews = JSON.parse(git(box.origin, "show", `${ref}:${base}/critique/reviews.json`)) as Record<string, unknown>[];
  const dispositions = JSON.parse(git(box.origin, "show", `${ref}:${base}/critique/dispositions.json`)) as Record<string, unknown>[];

  expect(Object.keys(pub.critique)).toEqual(["rounds", "reviewers", "findings", "decision"]);
  expect(pub.critique).toMatchObject({ rounds: 2, decision: "keep" });
  expect(pub.critique.reviewers).toEqual([
    { id: "opus", engine: "claude", model: "claude-opus-5-5", effort: "xhigh", outcome: "completed", costUsd: 1 },
    { id: "gemini4", engine: "agy", model: "gemini-4-argon", effort: "medium", outcome: "unavailable" },
    { id: "gemini", engine: "agy", model: "gemini-3.8-flash", effort: "high", outcome: "completed" },
    { id: "gpt", engine: "codex", model: "gpt-6-astra", effort: "high", outcome: "completed" },
  ]);
  // counts are the flattened dispositions'
  expect(pub.critique.findings).toEqual({ total: dispositions.length, accepted: 3, rejected: 3, deferred: 3 });
  expect(dispositions).toHaveLength(9);
  // shapes, key for key, as the registry's gate reads them
  expect(reviews.map((r) => `${r.reviewer}#${r.round}`)).toEqual(["opus#1", "gemini#1", "gpt#1", "opus#2", "gemini#2", "gpt#2"]);
  for (const r of reviews) expect(Object.keys(r)).toEqual(["reviewer", "round", "model", "effort", "verdict", "summary", "findings"]);
  for (const f of reviews.flatMap((r) => r.findings as Record<string, unknown>[])) expect(Object.keys(f)).toEqual(["id", "kind", "severity", "location", "claim", "evidence", "suggestion"]);
  for (const d of dispositions) {
    expect(Object.keys(d).slice(0, 5)).toEqual(["reviewer", "round", "findingId", "disposition", "reason"]);
    expect(Object.keys(d).length === 5 || Object.keys(d)[5] === "action").toBe(true);
  }
  expect(JSON.stringify([pub, reviews, dispositions])).not.toContain("null");
  // the PR says who reviewed
  const gh = JSON.parse(readFileSync(path.join(box.dir, "gh.log"), "utf8").trim()) as string[];
  expect(gh[gh.indexOf("--body") + 1]).toMatch(/- Critique: 2 rounds, decision keep; reviewers opus \(claude claude-opus-5-5\) completed, gemini4 \(agy gemini-4-argon\) unavailable/);
  // the kept copy of the reviewed post stays in the run: nothing of it is published
  expect(existsSync(at(run.id, "critique/round-1/reviewed/post/post.md"))).toBe(true);
  const published = git(box.origin, "ls-tree", "-r", "--name-only", ref, base).trim().split("\n");
  expect(published.filter((f) => f.startsWith(`${base}/critique/`))).toEqual([`${base}/critique/dispositions.json`, `${base}/critique/reviews.json`]);
  expect(published.filter((f) => f.includes("reviewed"))).toEqual([]);
  expect(git(box.origin, "show", `${ref}:${base}/post.md`)).toContain("revised after review round 1");
  // and the stub gate learned the record (counts, both files, rounds)
  expect(landed.landing?.gates.every((g) => g.ok)).toBe(true);

  // a run with no decided critique writes neither the block nor the directory
  expect(registryCritique(undefined)).toBeUndefined();
  expect(registryCritique(await readCritiqueDetail(path.join(box.dir, "nowhere")))).toBeUndefined();
});

/* ── the prompts ──────────────────────────────────────────────────────── */

test("prompts: the review prompt's lenses and contract; the writer's critique phases fill every slot", async () => {
  const file = await loadReviewPromptFile(ROOT);
  expect(file.sha).toMatch(/^[0-9a-f]{64}$/);
  const p = buildReviewPrompt(file, {
    reviewer: "gpt",
    model: "gpt-6-astra",
    effort: "high",
    round: 2,
    maxRounds: 2,
    topic: { kind: "free", text: "the token tax" },
    standard: "THE-STANDARD-TEXT",
    standardAddress: "recipes/index.json#technical-blog-post-authoring@0.1.0",
    today: "2026-10-05",
    postMd: "# A post\n\nBody [1].",
    sourcesJson: '[{"n":1}]',
  });
  expect(p, "an unfilled slot").not.toMatch(/\{\{[A-Z_0-9]+\}\}/);
  expect(p).not.toContain("section:");
  for (const required of [
    "ARTICLE-REVIEW",
    "LENS: ACCURACY",
    "LENS: ENGAGEMENT",
    "LENS: INSIGHT",
    "LENS: FORMAT",
    "Open the cited pages",
    "WHEN A CLAIM CANNOT BE VERIFIED",
    "NEVER REWRITE THE POST",
    "YOU ARE READ-ONLY",
    "Your whole final message is ONE JSON object",
    '"verdict": "publish" | "revise" | "rework"',
    '"kind": "factual" | "format" | "engagement" | "insight" | "voice"',
    '"severity": "blocker" | "major" | "minor"',
    "THE-STANDARD-TEXT",
    "# A post",
    "This is review round 2",
  ]) {
    expect(p, required).toContain(required);
  }

  const writer = await loadPromptFile(ROOT);
  const ctx = { topic: { kind: "free" as const, text: "t" }, standard: "S", standardAddress: "A", today: "2026-10-05", maxRounds: 2 };
  for (const phase of ["critique", "revise-research", "revise"] as const) {
    const w = buildPrompt(writer, phase, { ...ctx, round: 1 });
    expect(w, `${phase}: an unfilled slot`).not.toMatch(/\{\{[A-Z_0-9]+\}\}/);
    expect(w).toContain(`ARTICLE-PHASE: ${phase}`);
  }
  const first = buildPrompt(writer, "critique", { ...ctx, round: 1 });
  expect(first).toContain('"keep", "rewrite" or "research"');
  for (const contract of ["out/dispositions.json", "out/decision.json", '"findingId"', "accepted", "rejected", "deferred"]) expect(first).toContain(contract);
  const last = buildPrompt(writer, "critique", { ...ctx, round: 2 });
  expect(last).toContain("this is the LAST round");
  expect(last).not.toContain('"keep", "rewrite" or "research"');
  expect(buildPrompt(writer, "revise-research", { ...ctx, round: 1 })).toContain("KEEPS ITS NUMBER and its URL");
});

/* ── a post written around a trial: the METHOD lens (2026-10-18) ──────────── */

const TRIAL: PromptTrial = {
  ref: { id: "t-probe", verdict: "null", technique: "count-before-send", alternative: "character estimate", metric: "overflow rate", n: 12, sourceN: 1, applicationPath: "knowledge/se/llm/token-budgeting/applications/node--count-before-send.md" },
  prereg: {
    schema: "article-trial-prereg/1",
    subject: { bundle: "software-engineering", slug: "token-budgeting" },
    technique: "count-before-send",
    claim: "Count the request's tokens before sending it.",
    alternative: { name: "character estimate", description: "Characters over four.", source: { url: "https://example.org/estimate", title: "Estimating tokens", date: "2026-05-01" } },
    prior: "The count wins.",
    question: "Does counting beat estimating?",
    arms: [
      { id: "golden", label: "counted", description: "Count, then send." },
      { id: "alternative", label: "estimate", description: "Estimate, then send." },
    ],
    metric: { id: "overflow_rate", label: "overflow rate", unit: "percent", direction: "lower" },
    minEffect: { kind: "relative", value: 0.1 },
    thresholds: [],
    n: 12,
    controls: [{ id: "same-model", statement: "One model for both arms." }],
    stack: "node",
    environment: "node@24.12.0",
    budget: { wallMin: 20, modelCalls: 40 },
  },
  verdict: { schema: "article-trial-verdict/1", verdict: "null", reason: "No difference beyond the band.", arms: [{ id: "golden", n: 12, mean: 4.1, sd: 0.3, guardsCleared: true }, { id: "alternative", n: 12, mean: 4.2, sd: 0.4, guardsCleared: true }], delta: -0.1, band: 0.41, at: "2026-10-17T10:00:00.000Z" },
  results: {
    schema: "article-trial-results/1",
    arms: [
      { id: "golden", observations: Array.from({ length: 12 }, () => 4.1), guards: {} },
      { id: "alternative", observations: Array.from({ length: 12 }, () => 4.2), guards: {} },
    ],
    controls: [{ id: "same-model", held: true, evidence: "one model id in both logs" }],
    modelCalls: 24,
  },
};

test("trial prompts: the review carries the METHOD lens and the trial summary, appended to the classic review only for a trial", async () => {
  const file = await loadReviewPromptFile(ROOT);
  const ctx = { reviewer: "gpt", model: "gpt-6-astra", effort: "high", round: 1, maxRounds: 2, topic: { kind: "free" as const, text: "t" }, standard: "S", standardAddress: "A", today: "2026-10-18", postMd: "# P", sourcesJson: "[]" };
  const classic = buildReviewPrompt(file, ctx);
  const trial = buildReviewPrompt(file, { ...ctx, trial: TRIAL });
  expect(classic).not.toContain("LENS: METHOD");
  expect(trial.startsWith(classic), "the trial review is the classic review plus its section").toBe(true);
  expect(trial, "an unfilled slot").not.toMatch(/\{\{[A-Z_0-9]+\}\}/);
  for (const required of [
    "LENS: METHOD.",
    "`experiment/`",
    "CONFOUNDS",
    "ARM FAIRNESS",
    "n AGAINST THE FLOOR",
    "THE BAND",
    "OVERCLAIM",
    '`kind: "factual"`',
    "starts `METHOD:`",
    "THE TRIAL t-probe, measured first-hand",
    "- Verdict: NULL. No difference beyond the band.",
    "- Band, the smallest difference that counts: 10 percent of the golden arm's mean, resolved to 0.41 percent.",
    "| alternative (estimate) | 12 | 4.2 | 0.4 | cleared: none |",
    "Bootstrap 95 percent interval (reported, never decisive): none.",
    "- Model calls the harness made: 24 of 40 budgeted.",
    "  - same-model: One model for both arms. (held: one model id in both logs)",
  ]) {
    expect(trial, required).toContain(required);
  }

  // every writer phase of the critique and the check carries the trial-writer section
  const writer = await loadPromptFile(ROOT);
  for (const phase of ["critique", "revise-research", "revise", "fix"] as const) {
    const w = buildPrompt(writer, phase, { topic: { kind: "free", text: "t" }, standard: "S", standardAddress: "A", today: "2026-10-18", round: 1, maxRounds: 2, checkFailures: "- x", trial: TRIAL });
    expect(w, `${phase}: an unfilled slot`).not.toMatch(/\{\{[A-Z_0-9]+\}\}/);
    expect(w).toContain("METHOD FINDINGS");
    expect(w).toContain("`n=12 per arm`");
  }
});

test("trial seam: a reviewer workspace may hold experiment/, and anything else is still refused", () => {
  expect(REVIEW_WORKSPACE).toEqual(["post", "sources.json", "REVIEW.md", "experiment"]);
  const ws = path.join(box.dir, "review-ws");
  mkdirSync(path.join(ws, "post"), { recursive: true });
  mkdirSync(path.join(ws, "experiment"));
  writeFileSync(path.join(ws, "sources.json"), "[]");
  writeFileSync(path.join(ws, "REVIEW.md"), "ARTICLE-REVIEW");
  expect(() => assertIsolatedWorkspace(ws, REVIEW_WORKSPACE)).not.toThrow();
  writeFileSync(path.join(ws, "notes.txt"), "x");
  expect(() => assertIsolatedWorkspace(ws, REVIEW_WORKSPACE)).toThrow(/found: notes\.txt/);
});

test("trial seam: the experiment a workspace gets is text only, records first, at most 2 MB, and says what it left out", async () => {
  const dir = path.join(box.dir, "run");
  const put = (rel: string, data: string | Buffer) => {
    mkdirSync(path.dirname(path.join(dir, "experiment", rel)), { recursive: true });
    writeFileSync(path.join(dir, "experiment", rel), data);
  };
  put("prereg.json", "{}");
  put("verdict.json", "{}");
  put("REPORT.md", "# R\n");
  put("exec-logs/1.log", "ok\n");
  put("harness/a.csv", "x".repeat(900 * 1024));
  put("harness/b.csv", "x".repeat(900 * 1024));
  put("harness/c.csv", "x".repeat(900 * 1024));
  put("harness/model.bin", Buffer.alloc(16, 1));
  const to = path.join(box.dir, "ws", "experiment");
  const r = await copyExperimentText(dir, to);
  expect(r.copied.slice(0, 3)).toEqual(["prereg.json", "verdict.json", "REPORT.md"]);
  expect(r.copied).toEqual(expect.arrayContaining(["exec-logs/1.log", "harness/a.csv", "harness/b.csv"]));
  expect(r.copied).not.toContain("harness/c.csv");
  expect(r.omitted).toEqual(["harness/c.csv (921600 bytes, past the 2097152 byte text budget)", "harness/model.bin (not text)"]);
  expect(readFileSync(path.join(to, "OMITTED.txt"), "utf8")).toContain("harness/model.bin (not text)");
  expect(existsSync(path.join(to, "harness", "model.bin"))).toBe(false);
  expect(EXPERIMENT_TEXT_BUDGET).toBe(2 * 1024 * 1024);
  // nothing left out, no OMITTED.txt
  const clean = path.join(box.dir, "ws2", "experiment");
  await copyExperimentText(dir, clean, (rel) => rel.endsWith(".json"));
  expect(existsSync(path.join(clean, "OMITTED.txt"))).toBe(false);
});
