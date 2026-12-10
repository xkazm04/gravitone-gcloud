import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { parseAt } from "@gt/domain/door";
import { AppError, err, isAppError, ok, type Result } from "@gt/domain/errors";
import type { Actor, EventData } from "@gt/domain/event";
import { jobIdSchema } from "@gt/domain/ids";
import type { Job } from "@gt/domain/job";
import { LANE_CAPACITY } from "@gt/domain/lane";
import type { ModelOption, Receipt, ReceiptMode } from "@gt/domain/produce";
import { ROUND_VOICES, voicePickRefusal } from "@gt/domain/production";
import { designedFacts } from "@gt/domain/voiceCast";
import { blobStore } from "@gt/kernel/blob";
import { armLive, DRY } from "@gt/kernel/dryrun";
import { append } from "@gt/kernel/events";
import { completeCastIn } from "@gt/kernel/productions/cast";
import { enqueueIn, get, loadOutputs } from "@gt/kernel/job";
import { vendorHealth, type Producer, type StepContext, type StepOutcome } from "@gt/kernel/job-core";
import { readQueue } from "@gt/kernel/records/read";
import { receiptFor, type PlanLine } from "@gt/kernel/records/receipt";
import type { Reader, Store, Tx } from "@gt/kernel/store";
import { madeFree, madePaid } from "@gt/producers/research/partAct";
import { failureOf, meteredCall } from "@gt/producers/research/metered";
import {
  designCalls,
  defineProductionVoices,
  levelStep,
  previewAt,
  PRODUCTION_VOICES,
  VOICE_CREDIT,
  VOICES_REQUEST,
  type DesignOutput,
  type LevelOutput,
  type VoicesCreateRequest,
  type VoicesRoundRequest,
  type VoicesSlateRequest,
} from "@gt/producers/production-voices/define";

import { binsFrom, realSpawn } from "../foundry/scout/ingest.ts";
import { castRole } from "../games/acts.ts";
import { blobRootOf, kernel } from "../kernelProcess.ts";
import { afterWrite } from "../knowhow/hook.ts";
import { isMusicConfigured } from "../music/elevenlabs";
import { MUSIC_CODE, MusicError, musicRetryOf } from "../music/errors";
import { VOICE_CREDITS_REASON } from "../music/pricing";
import { AUDITION_MAX, AUDITION_MIN, createVoice, designVoices, DESIGN_MODEL, levelPreview, PREVIEW_LEVEL, previewsOfCall, type CreditReading } from "../music/voiceDesign";
import { silentWav } from "./voice.ts";
import { ownerData, voiceOwnerKey, voiceRunOf, type VoiceRoundOwner } from "./voiceOwner.ts";
import { createdVoiceOf, voicesRequestOf } from "./voiceRoundRead.ts";
import { slateAct, type SlateEngines } from "./voiceSlateActs.ts";
import { slatePickedIn } from "./voiceSlateRound.ts";
import { refOf, VOICES_LANE } from "./voiceSlates.ts";

export { voiceOwnerKey, type VoiceRoundOwner };
export { createdVoiceOf, voiceRoundOf, voicesRequestOf, type VoiceRound } from "./voiceRoundRead.ts";

// A CASTING ROUND'S VOICES, BOUND (spark concept-casting-stages S3): the ports of
// packages/producers/src/production-voices/define.ts over lib/music/voiceDesign.ts, the blob store and ffmpeg.
//
//   design  one vendor call through the step's meter. Live: its previews stored as blobs before the step books, with
//           what the API said it consumed. Dry: the vendor is never asked; silent stand-ins, booked as a would-call.
//   level   the design step's raw preview through two-pass loudnorm. Free, and a step of its own: a failure here cannot
//           re-buy the design. A dry stand-in is silence and is not measured.
//   slate   a model's slate of candidates: ./voiceSlateActs.ts.
//   create  the vendor voice from the operator's pick, on the slots the account has left (lib/music/voiceDesign.ts). The
//           cast is written with what the voice is and the engine it speaks on (@gt/domain/voiceCast).
//
// A CRASH: outputs booked before it are not repeated. The step that was in flight is the kernel's to report: on a paid
// lane the drive's death holds `cloud.elevenlabs` until the operator acknowledges it ("credits may be spent - look
// first"), then `retry` runs only what is missing. Nothing here can vouch that an unbooked call went unbilled.

const data = (x: unknown): EventData => JSON.parse(JSON.stringify(x)) as EventData;

export const PRODUCTION_VOICES_LANE = VOICES_LANE;
const DRY_PREVIEW_SECONDS = 8;
const STAND_IN_VOICE_ID = "dry-voice";

export type VoicesEngines = SlateEngines & { readonly create?: typeof createVoice };

const processStore = (): Result<Store> => {
  const k = kernel();
  return k.ok ? ok(k.value.store) : k;
};

/* ── The steps ────────────────────────────────────────────────────────────── */

/** A failure the vendor's answer may change feeds the breaker; anything else is the job's sentence. A fence lost, or a crash, stays the kernel's. */
function stepFailure(e: unknown): StepOutcome {
  if (!(e instanceof Error)) throw e;
  if (isAppError(e)) {
    // The retry answer is the vendor failure's own (lib/music/errors.ts), not the code's: a billed timeout is
    // `unavailable` and is still never run again. A failure that is not the vendor's keeps the old reading.
    const retry = musicRetryOf(e, "design");
    if (retry ?? e.code === "unavailable") return { kind: "vendor-failure", message: e.message };
    return failureOf(e);
  }
  // A MusicError that reached here unwrapped was never retried, and still is not; it now keeps its kind's code.
  return e instanceof MusicError ? { kind: "fatal", code: MUSIC_CODE[e.kind], message: e.message } : failureOf(e);
}

/** The bought audio could not be stored: fatal, because a retry would pay for it again. */
const notStored = (e: AppError, what: string): StepOutcome => ({ kind: "fatal", code: e.code, message: `voices: ${what} could not be stored: ${e.message}` });

function standInDesign(req: VoicesRoundRequest, k: number): readonly { readonly generatedVoiceId: string; readonly bytes: Uint8Array; readonly durationMs: number }[] {
  const n = previewsOfCall(req.count, k);
  return Array.from({ length: n }, (_, i) => ({ generatedVoiceId: `${STAND_IN_VOICE_ID}-${req.roundId}-${k}-${i + 1}`, bytes: silentWav(DRY_PREVIEW_SECONDS), durationMs: DRY_PREVIEW_SECONDS * 1000 }));
}

async function designAct(e: VoicesEngines, req: VoicesRoundRequest, k: number, ctx: StepContext): Promise<StepOutcome> {
  const count = previewsOfCall(req.count, k);
  const design = e.design ?? designVoices;
  const estimate = { seconds: 30, usd: null, unpricedReason: VOICE_CREDIT };
  const got = await meteredCall(ctx, {
    provider: "elevenlabs",
    model: DESIGN_MODEL,
    payload: { brief: req.brief, script: req.script, count, k },
    estimate,
    stand: () => null,
    live: async () => {
      const r = await design({ brief: req.brief, script: req.script, count }, e.deps);
      if (!r.ok) throw r.error;
      return { value: r.value, unpriced: VOICE_CREDITS_REASON };
    },
  });
  const raw = got === null ? standInDesign(req, k) : got.previews;
  const reading: CreditReading = got?.calls[0] ?? { used: 0, read: "unread", why: "a dry round: no vendor call" };
  const previews = [];
  for (const p of raw) {
    const blob = await ctx.fx.blob(p.bytes, got === null ? "audio/wav" : "audio/mpeg");
    if (!blob.ok) return notStored(blob.error, "a design preview");
    previews.push({ generatedVoiceId: p.generatedVoiceId, blob: blob.value, ...(p.durationMs === undefined ? {} : { durationMs: p.durationMs }) });
  }
  const out: DesignOutput = { k, previews, used: reading.used, read: reading.read, ...(reading.read === "unread" ? { why: reading.why } : {}), ...(got === null ? { dry: true as const } : {}) };
  return got === null ? madeFree(data(out)) : madePaid(data(out), ctx);
}

async function levelAct(e: VoicesEngines, root: string, req: VoicesRoundRequest, i: number, ctx: StepContext): Promise<StepOutcome> {
  const at = previewAt(ctx.outputs, req.count, i);
  if (!at.ok) throw at.error;
  if (at.value === undefined) return { kind: "fatal", code: "internal", message: `voices: preview ${i} was never stored` };
  const preview = at.value;
  if (ctx.job.mode.kind !== "live") return madeFree(data({ i, blob: preview.blob, lufs: PREVIEW_LEVEL.lufs, dry: true } satisfies LevelOutput));
  const bytes = await blobStore(root).read(preview.blob);
  if (!bytes.ok) throw bytes.error;
  const dir = await mkdtemp(path.join(tmpdir(), "gt-voice-level-"));
  try {
    const input = path.join(dir, `preview-${i}-raw.mp3`);
    const output = path.join(dir, `preview-${i}.mp3`);
    await writeFile(input, bytes.value);
    const r = await levelPreview({ spawn: e.spawn ?? realSpawn, ffmpeg: e.ffmpeg ?? binsFrom(process.env).ffmpeg }, input, output);
    if (!r.ok) return { kind: "fatal", code: r.error.code, message: r.error.message };
    const blob = await ctx.fx.blob(new Uint8Array(await readFile(output)), "audio/mpeg");
    if (!blob.ok) return notStored(blob.error, "a levelled preview");
    return madeFree(data({ i, blob: blob.value, lufs: r.value.lufs } satisfies LevelOutput));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function createAct(e: VoicesEngines, req: VoicesCreateRequest, ctx: StepContext): Promise<StepOutcome> {
  const create = e.create ?? createVoice;
  const estimate = { seconds: 5, usd: null, unpricedReason: VOICE_CREDIT };
  const voice = await meteredCall(ctx, {
    provider: "elevenlabs",
    model: DESIGN_MODEL,
    payload: { generatedVoiceId: req.generatedVoiceId, name: req.name },
    estimate,
    stand: () => ({ voiceId: `${STAND_IN_VOICE_ID}-${req.candidateId}` }),
    live: async () => {
      const r = await create({ generatedVoiceId: req.generatedVoiceId, name: req.name, brief: req.brief });
      if (!r.ok) throw r.error;
      return { value: r.value, unpriced: VOICE_CREDITS_REASON };
    },
  });
  const out = { voiceId: voice.voiceId, ...(ctx.job.mode.kind === "live" ? {} : { dry: true }) };
  return ctx.job.mode.kind === "live" ? madePaid(data(out), ctx) : madeFree(data(out));
}

/* ── The binding ──────────────────────────────────────────────────────────── */

/** Production's engines are the vendor door and ffmpeg; a test hands fakes. */
export function productionVoicesProducer(o: { readonly store?: () => Result<Store>; readonly engines?: VoicesEngines } = {}): Producer {
  const store = o.store ?? processStore;
  const e = o.engines ?? {};
  const rootOf = (): string => {
    const s = store();
    if (!s.ok) throw s.error;
    return blobRootOf(s.value);
  };
  const guarded = async (run: () => Promise<StepOutcome>): Promise<StepOutcome> => {
    try {
      return await run();
    } catch (x) {
      return stepFailure(x);
    }
  };
  return defineProductionVoices(PRODUCTION_VOICES_LANE, {
    request: (job) => {
      const s = store();
      return s.ok ? voicesRequestOf(s.value, job.id) : s;
    },
    design: (req, k, ctx) => guarded(() => designAct(e, req, k, ctx)),
    level: (req, i, ctx) => guarded(() => levelAct(e, rootOf(), req, i, ctx)),
    slate: (req, step, ctx) => guarded(() => slateAct(e, rootOf, req, step, ctx)),
    create: (req, ctx) => guarded(() => createAct(e, req, ctx)),
    ended: async (req, job, ending) => {
      if (ending !== "done") return;
      const s = store();
      if (!s.ok) throw s.error;
      const made = createdVoiceOf(s.value, job.id);
      if (!made.ok) throw made.error;
      if (req.owner !== undefined) {
        // A game's role: the voice goes onto the role in game.json, under the game's lock (lib/games/acts.ts castRole).
        const cast = await castRole(req.owner.slug, req.owner.roleId, { voiceId: made.value.voiceId, dry: made.value.dry, ...(req.voice === undefined ? {} : { voice: req.voice }) }, { by: { kind: "job", act: "cast voice" } });
        if (!cast.ok) throw cast.error;
        return;
      }
      if (req.productionId === undefined) throw new AppError("internal", `voice: ${job.id} names no production and no game`);
      const productionId = req.productionId;
      const done = s.value.tx((t) => completeCastIn(t, { productionId, roundId: req.roundId, voice: req.candidateId, voiceId: made.value.voiceId, dry: made.value.dry, ...(req.voice === undefined ? {} : { facts: req.voice }) }, { kind: "machine", id: job.id }));
      if (!done.ok) throw done.error;
      if (done.value !== undefined) afterWrite("character", done.value.character.id, s.value);
    },
    health: vendorHealth(async () => (isMusicConfigured() ? { ok: true } : { ok: false, reason: "no ElevenLabs key is configured on this box" })),
  });
}

/* ── The launches ─────────────────────────────────────────────────────────── */

function designOption(): ModelOption {
  const note = VOICE_CREDITS_REASON;
  return {
    key: `production-voices/elevenlabs/${DESIGN_MODEL}`,
    lane: PRODUCTION_VOICES_LANE,
    provider: "elevenlabs",
    model: DESIGN_MODEL,
    label: "voice design · 3 previews a call",
    secondsPerUnit: 30,
    usdPerUnit: 0,
    src: "illustrative",
    basis: { seconds: { src: "illustrative", note: "a design call's wall time, not yet measured here" }, usd: { src: "real", note } },
  };
}

export type VoiceRoundAsk = VoiceRoundOwner & {
  readonly roleId: string;
  readonly roundId: string;
  readonly brief: string;
  /** The audition line from `writeAudition`: already checked. */
  readonly script: string;
  readonly mode: ReceiptMode;
  readonly by: string;
  readonly actor: Actor;
  readonly dryOnly: boolean;
  /** Absent: answer with the receipt and launch nothing. */
  readonly token?: string;
  readonly now?: number;
};

export type VoiceRoundLaunch = { readonly kind: "receipt"; readonly receipt: Receipt } | { readonly kind: "stale"; readonly fresh: Receipt } | { readonly kind: "launched"; readonly jobId: string; readonly receipt: Receipt };

export const voiceRoundJobId = (productionId: string, roleId: string, roundId: string): string => `job:production-voices:${productionId}:${roleId}:${roundId}`;

/** A round's voices line on a receipt, also carried on the casting round's combined receipt. */
export function voiceRoundLine(ask: VoiceRoundAsk): PlanLine {
  const key = `voices:${voiceOwnerKey(ask)}/${ask.roundId}@${createHash("sha256").update(`${ask.brief}\u0000${ask.script}`).digest("hex").slice(0, 12)}`;
  return { key, label: `voice design · ${designCalls(ROUND_VOICES)} calls, ${ROUND_VOICES} previews`, lane: PRODUCTION_VOICES_LANE, units: designCalls(ROUND_VOICES), option: designOption(), after: [], order: 0, status: "pending" };
}

function roundReceipt(r: Reader, ask: VoiceRoundAsk, now: number): Receipt {
  const line = voiceRoundLine(ask);
  return receiptFor({ subject: { kind: "run", lane: "audio" }, lines: [line], plan: [line], queue: readQueue(r), capacity: LANE_CAPACITY, now, mode: ask.mode });
}

/** Enqueues a round's voices job, its request beside it: the casting round's confirm and this file's `requestVoiceRound`. */
export function enqueueVoiceRoundIn(t: Tx, ask: VoiceRoundAsk, mode: Job["mode"]): string {
  const jobId = voiceRoundJobId(voiceOwnerKey(ask), ask.roleId, ask.roundId);
  const script = ask.script.trim();
  enqueueIn(t, { id: jobId, of: { kind: "run", id: voiceRunOf(ask, ask.roundId) }, producer: PRODUCTION_VOICES, lane: PRODUCTION_VOICES_LANE, mode }, ask.actor);
  append(t, { actor: ask.actor, type: VOICES_REQUEST, subject: { kind: "job", id: jobId }, data: { act: "round", ...ownerData(ask), roleId: ask.roleId, roundId: ask.roundId, brief: ask.brief, script, count: ROUND_VOICES, by: ask.by } });
  return jobId;
}

/** A round's voices: the receipt, then its confirm. */
export function requestVoiceRound(store: Store, ask: VoiceRoundAsk): Result<VoiceRoundLaunch> {
  const script = ask.script.trim();
  if (script.length < AUDITION_MIN || script.length > AUDITION_MAX) return err("refused", `voice: an audition script is ${AUDITION_MIN}-${AUDITION_MAX} characters, this one ${script.length}`);
  const now = ask.now ?? Date.now();
  const token = ask.token;
  if (token === undefined) {
    const receipt = store.read((r) => roundReceipt(r, ask, now));
    return receipt.ok ? ok({ kind: "receipt", receipt: receipt.value }) : receipt;
  }
  return store.tx((t): VoiceRoundLaunch => {
    const receipt = roundReceipt(t, ask, now);
    if (receipt.token !== token) return { kind: "stale", fresh: receipt };
    const mode = ask.mode === "dry" ? ok(DRY) : armLive(ask.actor, t.at, `voices receipt ${token.slice(0, 12)} confirmed`, { dryOnly: ask.dryOnly });
    if (!mode.ok) throw mode.error;
    return { kind: "launched", jobId: enqueueVoiceRoundIn(t, ask, mode.value), receipt };
  });
}

export type VoicePickAsk = {
  readonly roundJobId: string;
  readonly candidateId: string;
  readonly name: string;
  /** When the operator played the preview: no play, no pick. */
  readonly heardAt?: string;
  readonly by: string;
  readonly actor: Actor;
  readonly mode: ReceiptMode;
  readonly dryOnly: boolean;
};

/**
 * The operator's pick, the only way a vendor voice is created. Refused for anyone else, for a preview never played, and
 * for a round that has not finished; a pick is one job, and picking the same candidate again is that job's conflict.
 */
export function pickVoice(store: Store, ask: VoicePickAsk, inTx?: (t: Tx) => void): Result<{ readonly jobId: string }> {
  if (ask.actor.kind !== "operator") return err("refused", `voice: only the operator picks a cast voice (${ask.actor.kind} tried)`);
  const unheard = voicePickRefusal(ask.heardAt === undefined ? {} : { heardAt: ask.heardAt });
  if (unheard !== undefined) return err("refused", unheard);
  const req = voicesRequestOf(store, ask.roundJobId);
  if (!req.ok) return req;
  const round = req.value;
  if (round.act === "create") return err("refused", `voice: ${ask.roundJobId} is not a design round`);
  const parsed = parseAt("job id", jobIdSchema, ask.roundJobId);
  if (!parsed.ok) return parsed;
  const job = get(store, parsed.value);
  if (!job.ok) return job;
  const roundState = job.value.job.state;
  if (roundState === "queued" || roundState === "running") return err("refused", `voice: the round is ${roundState}; it must finish before a pick`);
  const picked = round.act === "slate" ? slatePreview(store, round, ask) : roundPreview(store, round, ask);
  if (!picked.ok) return picked;
  const { generatedVoiceId, brief } = picked.value;
  const jobId = `${ask.roundJobId}:create-${ask.candidateId}`;
  return store.tx((t) => {
    const mode = ask.mode === "dry" ? ok(DRY) : armLive(ask.actor, t.at, `voice pick ${ask.candidateId}`, { dryOnly: ask.dryOnly });
    if (!mode.ok) throw mode.error;
    enqueueIn(t, { id: jobId, of: { kind: "run", id: voiceRunOf(round, round.roundId) }, producer: PRODUCTION_VOICES, lane: PRODUCTION_VOICES_LANE, mode: mode.value }, ask.actor);
    append(t, {
      actor: ask.actor,
      type: VOICES_REQUEST,
      subject: { kind: "job", id: jobId },
      data: { act: "create", ...ownerData(round), roleId: round.roleId, roundId: round.roundId, candidateId: ask.candidateId, generatedVoiceId, name: ask.name, brief, voice: designedFacts(ask.name), pickedBy: ask.by },
    });
    inTx?.(t);
    return { jobId };
  });
}

type PickedPreview = { readonly generatedVoiceId: string; readonly brief: string };

/** A slate's designed voice. A library voice exists already, so there is nothing to create. */
function slatePreview(store: Store, round: VoicesSlateRequest, ask: VoicePickAsk): Result<PickedPreview> {
  const ref = refOf(round);
  if (!ref.ok) return ref;
  const read = store.read((r) => slatePickedIn(r, ref.value, round.slate.id, ask.candidateId, ask.name));
  if (!read.ok) return read;
  if (!read.value.ok) return read.value;
  const v = read.value.value;
  return v.source === "library" ? err("refused", `voice: ${ask.candidateId} is a library voice; it is cast as it is`) : ok({ generatedVoiceId: v.generatedVoiceId, brief: v.description });
}

/** One of a round's five. */
function roundPreview(store: Store, round: VoicesRoundRequest, ask: VoicePickAsk): Result<PickedPreview> {
  const position = Number(/^voice-(\d+)$/.exec(ask.candidateId)?.[1] ?? NaN);
  if (!Number.isInteger(position) || position < 1 || position > round.count) return err("refused", `voice: ${ask.candidateId} is not a candidate of this round`);
  const outputs = store.read((r) => loadOutputs(r, ask.roundJobId));
  if (!outputs.ok) return outputs;
  const preview = previewAt(outputs.value, round.count, position);
  if (!preview.ok) return preview;
  if (preview.value === undefined || !outputs.value.has(levelStep(position))) return err("not-found", `voice: ${ask.candidateId} has no finished preview`);
  return ok({ generatedVoiceId: preview.value.generatedVoiceId, brief: round.brief });
}
