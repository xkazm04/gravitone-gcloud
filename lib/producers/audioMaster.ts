import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { AUDIO_MASTER_EVENTS, parseAudioMasterRequest, type AudioMasterMade, type AudioMasterRequest, type MasterResult } from "@gt/domain/audio.master";
import { AppError, err, isAppError, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { Job } from "@gt/domain/job";
import { LANE_CAPACITY, type ResourceLane } from "@gt/domain/lane";
import type { ModelOption, Receipt } from "@gt/domain/produce";
import { MASTER_DEFAULT, type MasterRecipe } from "@gt/domain/release";
import type { ProducerName } from "@gt/domain/run";
import { blobStore } from "@gt/kernel/blob";
import { liveEffects } from "@gt/kernel/effects";
import { append } from "@gt/kernel/events";
import { queryEvents } from "@gt/kernel/events-query";
import { enqueueIn, get } from "@gt/kernel/job";
import type { Producer, StepContext, StepOutcome } from "@gt/kernel/job-core";
import { runJob, type RunOptions, type RunReport } from "@gt/kernel/job-run";
import { readQueue } from "@gt/kernel/records/read";
import { receiptFor, type PlanLine } from "@gt/kernel/records/receipt";
import type { Store } from "@gt/kernel/store";

import type { HouseReference } from "../audio/houseCurve.ts";
import type { MasterOptions } from "../audio/sidecarMaster.ts";
import type { IncomingFile } from "../sound/takes.ts";
import type { SoundTake } from "../sound/types.ts";
import { blobRootOf, kernel } from "../kernelProcess.ts";

// THE AUDIO-MASTER JOB (spark audio-compose-unify S2): one take mastered with MASTER_DEFAULT (deep-1 since 2026-11-24) into a NEW take stacked on it
// (origin "master", stage "remaster", kept, parentId = the source), $0. The registry line is
//
//   { name: "audio-master", producer: audioMasterProducer() },
//
// THE LANE IS box.render: the cheapest unpaid lane that runs local work on this machine (ffmpeg renders, reel copies),
// capacity 1. The sidecar is CPU python (~20-35 s for five minutes, 2026-11-22), so it has no business on gpu.local's
// single card slot; it queues behind an ffmpeg render instead, which is the same box's same CPU.
//
// LAUNCHED AS THE SONG LAB'S POST-CHAIN IS (./yue2Jobs.ts): a free local job enqueued directly - no Run row, no ceiling,
// DRY (nothing here reaches a vendor) - answering a $0 receipt placed on box.render's queue. The request rides an event
// beside the enqueue in one transaction, ABOUT THE SOURCE TAKE (`audio.master.requested`, subject `take:<id>`), so the
// master stage reads a take's newest run with one indexed query; the job id names the take, and the producer finds its
// request among that take's by `runId`. When the version is filed, `audio.master.made` records what it was aimed at and
// the loudness before and after with its basis (@gt/domain/audio.master).
//
// THE TITLE IS THE SOURCE'S. No recipe and no "remaster" in it (release.problems VERSION_IN_TITLE flags a version word
// in a release title); the recipe, the reference and the numbers are on the take's note and the made event. The
// version carries no songId and no Suno facts, so archiving it (Keep original) archives it alone, never its source.
//
// NOTHING HERE IMPORTS `server-only` STATICALLY (tests/golden-path/producer-registry-loads.probe.spec.ts): the sound
// store, the sidecar and the reference load on a job's first step.

export const AUDIO_MASTER: ProducerName = "audio-master";
export const AUDIO_MASTER_LANE: ResourceLane = "box.render";
const RECIPE: MasterRecipe = MASTER_DEFAULT;
/** Receipt seconds: measured 2026-11-22 on this box, 34 s for a five-minute song with a reference curve measured cold. */
const SECONDS = 40;
const STEP = "master";

export type MasterEngines = {
  readonly getTake: (id: string) => Promise<SoundTake>;
  readonly takePath: (t: SoundTake) => string;
  readonly reference: (t: SoundTake) => Promise<HouseReference>;
  readonly master: (input: string, output: string, recipe: MasterRecipe, o: MasterOptions) => Promise<Result<MasterResult>>;
  readonly fileTake: (meta: Partial<SoundTake>, file: IncomingFile) => Promise<SoundTake>;
  /** The waveform of a written file (120 bars, 0..1), so the master stage draws it without decoding in the browser;
   *  null when it cannot be read - the strip then decodes, as it did before (spark audio-compose-unify S3). */
  readonly peaks?: (file: string) => Promise<readonly number[] | null>;
};

async function liveEngines(): Promise<MasterEngines> {
  const [takes, store, house, sidecar, run, measure] = await Promise.all([
    import("../sound/takes.ts"), import("../sound/store.ts"), import("../audio/houseCurve.ts"), import("../audio/sidecarMaster.ts"), import("../sound/measureRun.ts"), import("../sound/measure.ts"),
  ]);
  const decode = run.ffmpegDecode();
  return {
    getTake: takes.getTake,
    takePath: (t) => {
      if (t.file === null) throw new AppError("refused", `take ${t.id} has no audio file to master`);
      return store.filePathAbs(t.file.path);
    },
    reference: house.houseReference,
    master: sidecar.masterFile,
    fileTake: async (meta, file) => (await takes.createTake(meta, file)).take,
    peaks: async (file) => {
      const pcm = await decode(file);
      return pcm.ok ? measure.peaksOf(measure.samplesOf(pcm.value)) : null;
    },
  };
}

export type AudioMasterDeps = { readonly engines?: () => Promise<MasterEngines>; readonly store?: () => Result<Store> };

const processStore = (): Result<Store> => {
  const k = kernel();
  return k.ok ? ok(k.value.store) : k;
};

/* ── ids, the request ─────────────────────────────────────────────────────── */

const stamp = (now: number): string => new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
/** `job:audio-master:<takeId>:<stamp>-<tail>`; its run id is the same without `job:`. */
export const masterJobId = (takeId: string, now: number, tail: string = randomBytes(3).toString("hex")): string => `job:${AUDIO_MASTER}:${takeId}:${stamp(now)}-${tail}`;
const runIdOf = (jobId: string): string => jobId.replace(/^job:/, "");
/** The take a master job works on, read off its id. */
export const takeOfJob = (jobId: string): string | null => /^job:audio-master:([A-Za-z0-9_-]{1,80}):[^:]+$/.exec(jobId)?.[1] ?? null;
/** The version a job files: the same job filed twice is the same take. */
export const masterTakeId = (jobId: string): string => `st-mst-${createHash("sha256").update(jobId).digest("hex").slice(0, 16)}`;

/** The request a master job carries: the newest of its take's requests whose runId is the job's. */
export function masterRequestOf(store: Store, jobId: string): Result<AudioMasterRequest> {
  const takeId = takeOfJob(jobId);
  if (takeId === null) return err("invalid", `${jobId} is not an audio-master job id`);
  const page = queryEvents(store, { type: [AUDIO_MASTER_EVENTS.requested], subject: { kind: "take", id: takeId }, order: "desc", limit: 50 });
  if (!page.ok) return page;
  const e = page.value.events.find((x) => (x.data as { readonly runId?: unknown }).runId === runIdOf(jobId));
  return e === undefined ? err("not-found", `job ${jobId} carries no audio-master request`) : parseAudioMasterRequest(e.data);
}

/* ── the launch ───────────────────────────────────────────────────────────── */

const OPTION: ModelOption = {
  key: `audio-master/local/${RECIPE}`,
  lane: AUDIO_MASTER_LANE,
  provider: "local",
  model: RECIPE,
  label: `master · ${RECIPE}`,
  secondsPerUnit: SECONDS,
  usdPerUnit: 0,
  src: "real",
  basis: {
    seconds: { src: "real", note: "34 s measured on this box for a five-minute song, 2026-11-22; other box.render work queues ahead of it" },
    usd: { src: "real", note: "free: the local audio sidecar on this box's CPU; no vendor is paid" },
  },
};

export type MasterLaunch = { readonly jobId: string; readonly receipt: Receipt | null; readonly existing: boolean };
const OPEN: readonly Job["state"][] = ["planned", "queued", "running", "paused", "interrupted"];

/** The newest master job of a take and its request's time, if any. */
export function newestMasterJob(store: Store, takeId: string): Result<{ readonly job: Job; readonly at: string } | null> {
  const page = queryEvents(store, { type: [AUDIO_MASTER_EVENTS.requested], subject: { kind: "take", id: takeId }, order: "desc", limit: 1 });
  if (!page.ok) return page;
  const e = page.value.events[0];
  const runId = (e?.data as { readonly runId?: unknown } | undefined)?.runId;
  if (e === undefined || typeof runId !== "string") return ok(null);
  const j = get(store, `job:${runId}` as Parameters<typeof get>[1]);
  if (!j.ok) return j.error.code === "not-found" ? ok(null) : j;
  return ok({ job: j.value.job, at: e.at });
}

/** Master a take: one job on box.render and its request, or the take's job that is still open. */
export function launchMaster(store: Store, takeId: string, o: { readonly actor: Actor; readonly now?: number }): Result<MasterLaunch> {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(takeId)) return err("invalid", `not a take id: ${takeId}`);
  const held = newestMasterJob(store, takeId);
  if (!held.ok) return held;
  if (held.value !== null && OPEN.includes(held.value.job.state)) return ok({ jobId: held.value.job.id, receipt: null, existing: true });
  const now = o.now ?? Date.now();
  const jobId = masterJobId(takeId, now);
  const request: AudioMasterRequest = { runId: runIdOf(jobId), takeId, recipe: RECIPE, by: o.actor.id };
  return store.tx((t): MasterLaunch => {
    const plan: PlanLine[] = [{ key: `${jobId}/${STEP}`, label: `master · ${RECIPE}`, lane: AUDIO_MASTER_LANE, units: 1, option: OPTION, after: [], order: 0, status: "pending" }];
    const receipt = receiptFor({ subject: { kind: "run", lane: "audio" }, lines: plan, plan, queue: readQueue(t), capacity: LANE_CAPACITY, now, mode: "dry" });
    enqueueIn(t, { id: jobId, of: { kind: "run", id: runIdOf(jobId) }, producer: AUDIO_MASTER, lane: AUDIO_MASTER_LANE }, o.actor);
    append(t, { actor: o.actor, type: AUDIO_MASTER_EVENTS.requested, subject: { kind: "take", id: takeId }, data: { ...request } });
    return { jobId, receipt, existing: false };
  });
}

/* ── the step ─────────────────────────────────────────────────────────────── */

const fatal = (code: AppError["code"], message: string): StepOutcome => ({ kind: "fatal", code, message });
const thrown = (e: unknown): StepOutcome =>
  isAppError(e) ? fatal(e.code, e.message) : fatal("internal", e instanceof Error ? e.message : String(e));

const n1 = (v: number): string => v.toFixed(1);
export function masterNote(made: Pick<AudioMasterMade, "recipe" | "reference" | "before" | "after">): string {
  const ref = made.reference.kind === "genre" ? `the ${made.reference.genre} average of ${made.reference.n} kept songs` : `Misu Vol 2 (${made.reference.reason})`;
  return `master ${made.recipe} toward ${ref}: ${n1(made.before.lufs)} -> ${n1(made.after.lufs)} LUFS, ${n1(made.before.dbtp)} -> ${n1(made.after.dbtp)} dBTP (integrated, whole file)`;
}

async function masterStep(req: AudioMasterRequest, ctx: StepContext, e: MasterEngines, store: () => Result<Store>): Promise<StepOutcome> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "gt-audio-master-"));
  try {
    const src = await e.getTake(req.takeId);
    if (src.origin === "master") return fatal("refused", `take ${src.id} is itself a master; master its source instead`);
    const input = e.takePath(src);
    const ref = await e.reference(src);
    const out = path.join(dir, "master.flac");
    const m = await e.master(input, out, req.recipe, { referenceFiles: ref.files, ...(ref.cache === null ? {} : { referenceCache: ref.cache }) });
    if (!m.ok) return fatal(m.error.code, m.error.message);
    const { before, after } = m.value;
    if (before.lufs === null || after.lufs === null || before.truePeakDb === null || after.truePeakDb === null)
      return fatal("invalid", "the master's loudness was not measured (integrated LUFS or true peak missing)");
    const id = masterTakeId(ctx.job.id);
    const made: AudioMasterMade = {
      runId: req.runId, takeId: src.id, masterId: id, recipe: req.recipe, reference: ref.reference,
      before: { lufs: before.lufs, dbtp: before.truePeakDb }, after: { lufs: after.lufs, dbtp: after.truePeakDb }, basis: "integrated, whole file",
    };
    const bytes = new Uint8Array(await readFile(out));
    // The version's own length, from its FLAC header - a source that was never measured must not make its master
    // unreleasable (release refuses a take with no measured length).
    const ownS = flacDurationS(bytes);
    const peaks = e.peaks === undefined ? null : await e.peaks(out).catch(() => null /* drop: a waveform is a convenience; the strip decodes without it */);
    const take = await e.fileTake(
      {
        id, title: src.title, kind: src.kind, provider: src.provider, op: "manual", origin: "master", terms: src.terms, prompt: src.prompt,
        tempoBpm: src.tempoBpm, key: src.key, durationS: ownS ?? src.durationS, parentId: src.id, group: src.group, verdict: "kept", stage: "remaster",
        note: masterNote(made), fileName: `${id}.flac`, ...(peaks === null || peaks.length === 0 ? {} : { peaks: [...peaks] }),
        measured: { tempoBpm: src.measured?.tempoBpm ?? null, key: src.measured?.key ?? null, energy: null, durationS: ownS ?? src.measured?.durationS ?? null, lufs: after.lufs, truePeakDb: after.truePeakDb },
      },
      { bytes, mime: "audio/flac", name: `${id}.flac` },
    );
    const s = store();
    if (!s.ok) return fatal(s.error.code, s.error.message);
    // A resumed step (job-resume.ts: audio-master is resumable) files the same take id, which the sound store answers
    // with the take it holds; the made event is written once per version too, so the ledger does not say it twice.
    const said = queryEvents(s.value, { type: [AUDIO_MASTER_EVENTS.made], subject: { kind: "take", id: src.id }, order: "desc", limit: 50 });
    if (!said.ok) return fatal(said.error.code, said.error.message);
    if (!said.value.events.some((x) => (x.data as { readonly masterId?: unknown }).masterId === id)) {
      const w = s.value.tx((t) => append(t, { actor: { kind: "machine", id: AUDIO_MASTER }, type: AUDIO_MASTER_EVENTS.made, subject: { kind: "take", id: src.id }, data: { ...made } }));
      if (!w.ok) return fatal(w.error.code, w.error.message);
    }
    return { kind: "produced", output: { takeId: take.id, sourceTakeId: src.id, reference: { ...ref.reference }, lufs: after.lufs, dbtp: after.truePeakDb }, costUsd: 0 };
  } catch (x) {
    return thrown(x);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined /* drop: a temp dir left behind is the OS's to clear; the take is filed */);
  }
}

/** A FLAC file's length in seconds from its STREAMINFO block (sample rate: 20 bits at byte 18; total samples: 36 bits
 *  ending at byte 25), or null when the bytes are not a FLAC with a stated total. Exported for its test. */
export function flacDurationS(b: Uint8Array): number | null {
  if (b.length < 26 || b[0] !== 0x66 || b[1] !== 0x4c || b[2] !== 0x61 || b[3] !== 0x43) return null;
  const at = (i: number): number => b[i] ?? 0;
  const rate = (at(18) << 12) | (at(19) << 4) | (at(20) >> 4);
  const total = (at(21) & 0x0f) * 2 ** 32 + ((at(22) << 24) >>> 0) + (at(23) << 16) + (at(24) << 8) + at(25);
  return rate > 0 && total > 0 ? Math.round((total / rate) * 1000) / 1000 : null;
}

/* ── the producer ─────────────────────────────────────────────────────────── */

export function audioMasterProducer(o: AudioMasterDeps = {}): Producer {
  const store = o.store ?? processStore;
  const known = new Map<string, Result<AudioMasterRequest>>();
  const requestOf = (job: Job): Result<AudioMasterRequest> => {
    const held = known.get(job.id);
    if (held?.ok === true) return held;
    const s = store();
    const read = s.ok ? masterRequestOf(s.value, job.id) : s;
    known.set(job.id, read);
    return read;
  };
  let engines: Promise<MasterEngines> | undefined;
  return {
    lane: AUDIO_MASTER_LANE,
    async health(job) {
      if (job !== undefined) requestOf(job);
      return { ok: true };
    },
    plan(job, outputs) {
      const req = known.get(job.id);
      if (req === undefined) throw new AppError("internal", `audio-master job ${job.id} was planned before its request was read`);
      if (!req.ok) throw req.error;
      return outputs.has(STEP) ? [] : [{ name: STEP, estimate: { seconds: SECONDS, usd: 0 } }];
    },
    async perform(step, ctx) {
      if (step.name !== STEP) return fatal("internal", `an audio-master job has no step ${step.name}`);
      const req = requestOf(ctx.job);
      if (!req.ok) return fatal(req.error.code, req.error.message);
      engines ??= (o.engines ?? liveEngines)();
      return masterStep(req.value, ctx, await engines, store);
    },
  };
}

/** Drive one master job in this process (a test, a CLI): the worker's rules. */
export function driveMaster(store: Store, jobId: string, producer: Producer, opts: RunOptions = {}): Promise<Result<RunReport>> {
  return runJob(liveEffects(store, blobStore(blobRootOf(store))), producer, jobId, opts);
}
