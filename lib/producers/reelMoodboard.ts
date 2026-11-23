// A NEW REEL'S MOODBOARD AS A KERNEL JOB (WP-C, 2026-11-22) - three concept images for the draft on /reels/new, made on
// the operator's ChatGPT seat (one `codex exec` image turn each, lib/imaging/local/codex.ts drawCodex, the lib port of
// the trailer's codexImage), stored as blobs, and filed into the conversation as one image turn.
//
//   reel-moodboard   seat.text   draw   three image turns in parallel (90-140 s each, 3 at once measured 2026-11-22)
//                                post   one `reel-chat.turn` with an image piece onto the thread the proposal was on
//
// RECEIPT FIRST, as every /reels job (./reel.ts launchReelJob): no token answers the receipt and launches nothing;
// the confirm carries the token back, a stale one answers the fresh receipt, and an open moodboard on the thread
// answers that job, never a second. The seat line is UNPRICED (the ChatGPT seat bills no image; its quota is the
// limit). GRAVITONE_DRY_ONLY=1 refuses a live launch (kernel armLive), and a dry job draws stand-ins.
//
// A MOODBOARD IS A LOOK REFERENCE (lib/reel/moodboard.ts): the model invents every name and number it draws. Every
// technique is TEXT ONLY (the owner, 2026-11-22): no image is attached to a turn, t3 included.
//
// It runs on the worker like any job, and in this process too (`driveMoodboardJob`, the worker's own rules): the
// /reels/new accept drives it right after the launch, and the lane's lease keeps a worker from running it twice.
import { createHash } from "node:crypto";

import { z } from "zod";

import { parseAt, type Parsed } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { estimateSchema, type Estimate } from "@gt/domain/estimate";
import { jobIdSchema } from "@gt/domain/ids";
import { jobSchema, type Job } from "@gt/domain/job";
import { LANE_CAPACITY, type ResourceLane } from "@gt/domain/lane";
import type { ModelOption, Receipt, ReceiptMode } from "@gt/domain/produce";
import { armLive, dryOnlyFrom, DRY } from "@gt/kernel/dryrun";
import { append } from "@gt/kernel/events";
import { queryEvents } from "@gt/kernel/events-query";
import { enqueueIn } from "@gt/kernel/job";
import type { MissingStep, Producer } from "@gt/kernel/job-core";
import { runJob, type RunReport } from "@gt/kernel/job-run";
import { readQueue } from "@gt/kernel/records/read";
import { receiptFor, type PlanLine } from "@gt/kernel/records/receipt";
import type { Reader, Store } from "@gt/kernel/store";

import { CODEX_MODEL } from "../imaging/local/codex.ts";
import { kernel } from "../kernelProcess.ts";
import { MOODBOARD_DEFAULT, MOODBOARD_TECHNIQUES, moodboardPrompts, type MoodboardTechnique } from "../reel/moodboard.ts";
import { parseIdea } from "../reel/state.ts";
import { effectsFor } from "./extract.ts";
import { drawAct, LIVE_MOODBOARD_ENGINES, postAct, type MoodboardEngines } from "./reelMoodboardActs.ts";
import { CODEX_SEAT } from "./scoutStillOption.ts";

export const REEL_MOODBOARD = "reel-moodboard";
export const MOODBOARD_LANE: ResourceLane = "seat.text";
/** The event that carries a moodboard job's request (subject: the job). */
export const MOODBOARD_REQUEST = "reel.moodboard-requested";
export const MOODBOARD_STEPS = ["draw", "post"] as const;
export type MoodboardStep = (typeof MOODBOARD_STEPS)[number];

/** One image turn, the slowest of the three measured on 2026-11-22; three run at once, so the step is one turn long. */
const DRAW_SECONDS = 140;

const THREAD = /^[a-z0-9-]{1,64}$/;
const SHA = /^[0-9a-f]{64}$/;

export const moodboardRequestSchema = z
  .object({
    /** The conversation thread the images are filed onto. */
    thread: z.string().regex(THREAD),
    /** The proposal the person accepted, when it came from one. */
    proposal: z.string().regex(THREAD).optional(),
    technique: z.enum(MOODBOARD_TECHNIQUES),
    prompts: z.array(z.string().min(1).max(8000)).min(1).max(6),
    /** A request filed before 2026-11-22's text-only rule named t3's reference image; it is read and never sent. */
    ref: z.string().regex(SHA).optional(),
    title: z.string().min(1).max(200),
    estimates: z.object({ draw: estimateSchema, post: estimateSchema }).strict(),
    by: z.string().min(1).max(200),
  })
  .strict();
export type MoodboardRequest = Parsed<z.output<typeof moodboardRequestSchema>>;

export const parseMoodboardRequest = (raw: unknown): Result<MoodboardRequest> => parseAt("reel moodboard request", moodboardRequestSchema, raw);

/* ── ids ──────────────────────────────────────────────────────────────────── */

export const moodboardJobId = (thread: string, n: number): string => `job:${REEL_MOODBOARD}:${thread}:${n}`;
const ID_RE = /^job:reel-moodboard:([a-z0-9-]{1,64}):([1-9]\d*)$/;

export function parseMoodboardJobId(id: string): { readonly thread: string; readonly n: number } | undefined {
  const m = ID_RE.exec(id);
  return m === null ? undefined : { thread: m[1] ?? "", n: Number(m[2]) };
}

/* ── the receipt ──────────────────────────────────────────────────────────── */

const ESTIMATES: { readonly draw: Estimate; readonly post: Estimate } = {
  draw: { seconds: DRAW_SECONDS, usd: null, unpricedReason: CODEX_SEAT },
  post: { seconds: 1, usd: 0 },
};

function optionOf(step: MoodboardStep, images: number): ModelOption {
  if (step === "draw") {
    return {
      key: `${REEL_MOODBOARD}/codex/${CODEX_MODEL}`,
      lane: MOODBOARD_LANE,
      provider: "codex",
      model: CODEX_MODEL,
      label: `${images} concept images · 16:9 · codex`,
      secondsPerUnit: DRAW_SECONDS,
      usdPerUnit: null,
      unpricedReason: CODEX_SEAT,
      src: "real",
      basis: { seconds: { src: "real", note: "90-140 s an image, three at once, measured 2026-11-22 over the reel bake-off" }, usd: { src: "real", note: CODEX_SEAT } },
    };
  }
  return { key: `${REEL_MOODBOARD}/local/post`, lane: MOODBOARD_LANE, provider: "local", model: "post", label: "post · local", secondsPerUnit: 1, usdPerUnit: 0, src: "illustrative", basis: { seconds: { src: "illustrative", note: "one ledger append" }, usd: { src: "real", note: "free: nothing is called" } } };
}

type Body = Omit<MoodboardRequest, "by">;

function receiptIn(r: Reader, body: Body, mode: ReceiptMode, now: number): Receipt {
  const key = `${REEL_MOODBOARD}:${body.thread}@${createHash("sha256").update(JSON.stringify([body.technique, body.prompts])).digest("hex").slice(0, 12)}`;
  const lines: PlanLine[] = MOODBOARD_STEPS.map((step, i) => ({ key: `${key}/${step}`, label: step, lane: MOODBOARD_LANE, units: 1, option: optionOf(step, body.prompts.length), after: i === 0 ? [] : [`${key}/${MOODBOARD_STEPS[i - 1] ?? ""}`], order: i, status: "pending" }));
  return receiptFor({ subject: { kind: "run", lane: "image" }, lines, plan: lines, queue: readQueue(r), capacity: LANE_CAPACITY, now, mode });
}

/* ── launch ───────────────────────────────────────────────────────────────── */

export type MoodboardAsk = {
  readonly thread: string;
  readonly proposal?: string;
  /** The card's idea: the prompts read it; parseIdea judges it first. */
  /** `transcript`: the frame written as text, what t3 draws from (text only: no image is ever attached). */
  readonly draft: { readonly title: string; readonly hook: string; readonly path: string; readonly transcript?: string };
  readonly technique?: MoodboardTechnique;
  readonly mode: ReceiptMode;
  readonly actor: Actor;
  readonly token?: string;
  readonly dryOnly: boolean;
  readonly now?: number;
  readonly store?: Store;
};

export type MoodboardLaunch =
  | { readonly kind: "receipt"; readonly receipt: Receipt }
  | { readonly kind: "stale"; readonly fresh: Receipt }
  | { readonly kind: "launched"; readonly jobId: string; readonly receipt: Receipt }
  | { readonly kind: "existing"; readonly jobId: string; readonly state: Job["state"] };

const processStore = (): Result<Store> => {
  const k = kernel();
  return k.ok ? ok(k.value.store) : k;
};

const isOpen = (s: Job["state"]): boolean => s !== "done" && s !== "failed" && s !== "cancelled";

function jobsOf(r: Reader, thread: string): Job[] {
  const out: Job[] = [];
  for (const row of r.all("SELECT record FROM jobs WHERE id LIKE ? ORDER BY n", `job:${REEL_MOODBOARD}:${thread}:%`)) {
    const j = parseAt("job record", jobSchema, JSON.parse(String(row["record"])) as unknown);
    if (j.ok && parseMoodboardJobId(j.value.id)?.thread === thread) out.push(j.value);
  }
  return out;
}

/** The moodboard of a draft: its receipt (no token), or its confirm. */
export function launchMoodboard(a: MoodboardAsk): Result<MoodboardLaunch> {
  if (!THREAD.test(a.thread)) return err("invalid", "a moodboard is filed onto a conversation thread");
  const idea = parseIdea(a.draft);
  if (typeof idea === "string") return err("refused", `a moodboard reads the idea: ${idea}`);
  const technique = a.technique ?? MOODBOARD_DEFAULT;
  const prompts = moodboardPrompts({ ...idea, ...(a.draft.transcript === undefined ? {} : { transcript: a.draft.transcript }) }, technique);
  if (typeof prompts === "string") return err("refused", prompts);
  const s = a.store === undefined ? processStore() : ok(a.store);
  if (!s.ok) return s;
  const store = s.value;
  const open = store.read((r) => jobsOf(r, a.thread).filter((j) => isOpen(j.state)).at(-1));
  if (!open.ok) return open;
  if (open.value !== undefined) return ok({ kind: "existing", jobId: open.value.id, state: open.value.state });

  const body: Body = { thread: a.thread, ...(a.proposal === undefined ? {} : { proposal: a.proposal }), technique, prompts: [...prompts], title: idea.title, estimates: ESTIMATES };
  const now = a.now ?? Date.now();
  const first = store.read((r) => receiptIn(r, body, a.mode, now));
  if (!first.ok) return first;
  if (a.token === undefined) return ok({ kind: "receipt", receipt: first.value });
  const token = a.token;
  const out = store.tx((t): Result<MoodboardLaunch> => {
    const receipt = receiptIn(t, body, a.mode, now);
    if (receipt.token !== token) return ok({ kind: "stale", fresh: receipt });
    const mode = a.mode === "dry" ? ok(DRY) : armLive(a.actor, t.at, `${REEL_MOODBOARD} receipt ${token.slice(0, 12)} confirmed`, { dryOnly: a.dryOnly });
    if (!mode.ok) return mode;
    const n = t.all("SELECT id FROM jobs WHERE id LIKE ?", `job:${REEL_MOODBOARD}:${a.thread}:%`).reduce((m, row) => Math.max(m, parseMoodboardJobId(String(row["id"]))?.n ?? 0), 0) + 1;
    const jobId = moodboardJobId(a.thread, n);
    const parsed = parseAt("job id", jobIdSchema, jobId);
    if (!parsed.ok) return parsed;
    enqueueIn(t, { id: jobId, of: { kind: "run", id: `reel-chat:${a.thread}/moodboard` }, producer: REEL_MOODBOARD, lane: MOODBOARD_LANE, mode: mode.value }, a.actor);
    append(t, { actor: a.actor, type: MOODBOARD_REQUEST, subject: { kind: "job", id: jobId }, data: JSON.parse(JSON.stringify({ ...body, by: a.actor.id })) });
    return ok({ kind: "launched", jobId, receipt });
  });
  return out.ok ? out.value : out;
}

/* ── the binding ──────────────────────────────────────────────────────────── */

export function moodboardRequestOf(store: Store, jobId: string): Result<MoodboardRequest> {
  const page = queryEvents(store, { type: [MOODBOARD_REQUEST], subject: { kind: "job", id: jobId }, limit: 1 });
  if (!page.ok) return page;
  const e = page.value.events[0];
  return e === undefined ? err("not-found", `job ${jobId} carries no moodboard request`) : parseMoodboardRequest(e.data);
}

/** The producer lib/producers/registry.ts carries: one request read per job and kept. */
export function moodboardProducer(o: { readonly store?: () => Result<Store>; readonly engines?: MoodboardEngines } = {}): Producer {
  const store = o.store ?? processStore;
  const e = o.engines ?? LIVE_MOODBOARD_ENGINES;
  const known = new Map<string, Result<MoodboardRequest>>();
  const requestOf = (job: Job): Result<MoodboardRequest> => {
    const held = known.get(job.id);
    if (held?.ok === true) return held;
    const s = store();
    const read = s.ok ? moodboardRequestOf(s.value, job.id) : s;
    known.set(job.id, read);
    return read;
  };
  return {
    lane: MOODBOARD_LANE,
    async health(job) {
      if (job !== undefined) requestOf(job);
      return { ok: true };
    },
    plan(job, outputs): MissingStep[] {
      const req = requestOf(job);
      if (!req.ok) throw req.error;
      return MOODBOARD_STEPS.filter((name) => !outputs.has(name)).map((name) => {
        const estimate = req.value.estimates[name];
        return { name, estimate, ...(estimate.usd === null ? { credit: estimate.unpricedReason ?? CODEX_SEAT } : {}) };
      });
    },
    async perform(step, ctx) {
      const req = requestOf(ctx.job);
      if (!req.ok) return { kind: "fatal", code: req.error.code, message: req.error.message };
      const s = store();
      if (!s.ok) return { kind: "fatal", code: s.error.code, message: s.error.message };
      if (step.name === "draw") return drawAct(e, s.value, req.value, ctx);
      if (step.name === "post") return postAct(s.value, req.value, ctx);
      return { kind: "fatal", code: "internal", message: `a moodboard job has no step ${step.name}` };
    },
  };
}

/** Drive one moodboard job on this process (the /reels/new accept, a test, a CLI): the worker's rules. */
export function driveMoodboardJob(store: Store, location: string, jobId: string, o: { readonly dryOnly?: boolean; readonly engines?: MoodboardEngines } = {}): Promise<Result<RunReport>> {
  const producer = moodboardProducer({ store: () => ok(store), ...(o.engines === undefined ? {} : { engines: o.engines }) });
  return runJob(effectsFor(store, location), producer, jobId, { dryOnly: o.dryOnly ?? dryOnlyFrom(process.env) });
}
