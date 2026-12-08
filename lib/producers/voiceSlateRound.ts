import type { BlobRef } from "@gt/domain/blob";
import { err, ok, type Result } from "@gt/domain/errors";
import type { Job } from "@gt/domain/job";
import type { ModelOption } from "@gt/domain/produce";
import { designedFacts, type VoiceFacts } from "@gt/domain/voiceCast";
import { candidateName, voiceIdsOf, type SlateBill, type SlateCandidate, type SlateCandidateView, type SlateMark, type SlateRoundView, type SlateVoice, type VoiceSlate } from "@gt/domain/voiceSlate";
import { append } from "@gt/kernel/events";
import { enqueueIn } from "@gt/kernel/job";
import type { PlanLine } from "@gt/kernel/records/receipt";
import type { Reader, Store } from "@gt/kernel/store";
import { PRODUCTION_VOICES, VOICES_REQUEST } from "@gt/producers/production-voices/define";
import { DESIGN_SECONDS, failureAt, lineOutputSchema, previewsOutputSchema, READ_SECONDS, readOutput, slateBill, slateDesignStep, slatePlan, type SlateWork } from "@gt/producers/production-voices/slate";

import { blobRoute } from "../library/media.ts";
import { VOICE_CREDITS_REASON } from "../music/pricing";
import { SLATE_DESIGN_MODEL } from "../music/voiceDesign";
import { inFlight, launch, operatorOnly, type CastLaunch, type CastLaunchInput, type Plan } from "./castLaunch.ts";
import { ownerData, voiceRunOf } from "./voiceOwner.ts";
import { castKey, clipsOf, heardOn, heldIn, marksIn, recordingsIn, slateIn, slateJobId, VOICES_LANE, type CastRef, type Recording } from "./voiceSlates.ts";

// A SLATE'S ROUND (spark game-engine WP-V): its receipt, its recording and what the owner hears. The slate is on the
// ledger (./voiceSlates.ts); the steps are ./voiceSlateActs.ts.
//
// THE RECEIPT has one line per candidate that buys something, its units the CHARACTERS sent; `bill` carries the same
// figures with the candidates that buy nothing and the total. No dollars: the plan bills credits, at no declared rate.
//
// RECORDED AGAIN: a finished recording whose candidates failed, or a dry one heard through, is asked for again as the next
// attempt, which holds every clip already bought and prices the rest. One that stopped half way is also the kernel's to retry.

/* ── The launch ───────────────────────────────────────────────────────────── */

function option(c: SlateCandidate, s: VoiceSlate, characters: number): ModelOption {
  const designed = c.source === "designed";
  const model = designed ? SLATE_DESIGN_MODEL : s.speech.model;
  const seconds = designed ? DESIGN_SECONDS : s.lines.length * READ_SECONDS;
  // Nothing left to buy and the levelling still to do: ffmpeg's own free pass.
  if (characters === 0) return { key: "production-voices/ffmpeg", lane: VOICES_LANE, provider: "ffmpeg", model: "ebur128", label: "levelling", secondsPerUnit: 3, usdPerUnit: 0, src: "illustrative", basis: { seconds: { src: "illustrative", note: "one candidate's clips, not yet measured" }, usd: { src: "real", note: "runs on this box" } } };
  return {
    key: `production-voices/elevenlabs/${model}`,
    lane: VOICES_LANE,
    provider: "elevenlabs",
    model,
    label: designed ? "voice design · 3 previews" : "audition lines",
    secondsPerUnit: seconds / characters,
    usdPerUnit: null,
    unpricedReason: VOICE_CREDITS_REASON,
    src: "illustrative",
    basis: { seconds: { src: "illustrative", note: "a candidate's calls, not yet measured here" }, usd: { src: "real", note: VOICE_CREDITS_REASON } },
  };
}

export type SlatePlan = Plan & { readonly bill: SlateBill; readonly jobId: string; readonly slate: VoiceSlate };

/** One slate's recording as a plan: what it still buys, and the job that would buy it. `roundId`: the production round it is
 *  heard in, whose cast the pick completes; a game's is the slate itself. */
export function slatePlanIn(r: Reader, ref: CastRef, slateId: string | undefined, input: CastLaunchInput & { readonly roundId?: string }): Result<SlatePlan> {
  const found = slateIn(r, ref, slateId);
  if (!found.ok) return found;
  const slate = found.value;
  const before = recordingsIn(r, ref, slate.id);
  const last = before.at(-1)?.job;
  if (last !== undefined && last.state !== "done" && last.state !== "failed" && last.state !== "cancelled") return err("refused", `voice: ${slate.id} of ${castKey(ref)} is ${last.state}${inFlight(last.state) ? "" : `; resume ${last.id} instead`}`);
  if (last?.mode.kind === "live" && input.mode === "dry") return err("refused", `voice: ${slate.id} has been recorded live; a dry round would only lay silence over it`);
  const work: SlateWork = { slate, held: heldIn(r, ref, slate, input.mode) };
  const missing = new Set(slatePlan(work, new Map(), VOICE_CREDITS_REASON).map((s) => s.name.split(":")[1] ?? ""));
  if (missing.size === 0 && before.some((x) => x.job.mode.kind === input.mode)) return err("refused", `voice: every candidate of ${slate.id} is recorded`);
  const bill = slateBill(work);
  const attempt = before.length + 1;
  const jobId = slateJobId(ref, slate.id, attempt);
  const lines = slate.candidates.flatMap((c, order): PlanLine[] => {
    const characters = bill.candidates.find((b) => b.id === c.id)?.characters ?? 0;
    if (!missing.has(c.id)) return [];
    const label = characters === 0 ? `${candidateName(c)} · levelling` : `${candidateName(c)} · ${characters} characters${c.source === "designed" ? ", 3 previews" : ""}`;
    return [{ key: `slate:${castKey(ref)}/${slate.id}.${attempt}/${c.id}`, label, lane: VOICES_LANE, units: Math.max(1, characters), option: option(c, slate, characters), after: [], order, status: "pending" }];
  });
  return ok({
    lines,
    lane: "audio",
    bill,
    jobId,
    slate,
    apply: (t, mode) => {
      enqueueIn(t, { id: jobId, of: { kind: "run", id: voiceRunOf(ref, slate.id) }, producer: PRODUCTION_VOICES, lane: VOICES_LANE, mode }, input.actor);
      append(t, { actor: input.actor, type: VOICES_REQUEST, subject: { kind: "job", id: jobId }, data: { act: "slate", ...ownerData(ref), roleId: ref.roleId, roundId: input.roundId ?? slate.id, slate, held: work.held, by: input.by } });
      return jobId;
    },
  });
}

export type SlateLaunch = CastLaunch & { readonly bill: SlateBill };

/** A slate's receipt, then (with its token) its recording. Only the owner confirms, a dry round included. */
export function requestSlateRound(store: Store, ref: CastRef, slateId: string | undefined, input: CastLaunchInput): Result<SlateLaunch> {
  if (input.token !== undefined) {
    const can = operatorOnly(input.actor, "confirms a slate's receipt");
    if (!can.ok) return can;
  }
  let bill: SlateBill = { candidates: [], characters: 0 };
  const r = launch(store, input, (reader) => {
    const p = slatePlanIn(reader, ref, slateId, input);
    if (p.ok) bill = p.value.bill;
    return p;
  });
  return r.ok ? ok({ ...r.value, bill }) : r;
}

/* ── What the owner hears ─────────────────────────────────────────────────── */

const urlOf = (b: BlobRef): string => blobRoute(b.sha256, b.mime) ?? `/api/blob/${b.sha256}`;

function voicesOf(c: SlateCandidate, x: Recording | undefined, marks: readonly SlateMark[]): readonly SlateVoice[] {
  const clips = x === undefined ? undefined : clipsOf(x, c)?.clips;
  return voiceIdsOf(c).map((id) => {
    const mark = marks.find((m) => m.voiceId === id);
    const mine = (clips ?? []).filter((k) => c.source === "library" || id === `${c.id}-p${k.p ?? 0}`);
    return { id, clips: mine.map((k) => ({ ...(k.line === undefined ? {} : { line: k.line }), url: urlOf(k.blob), lufs: k.lufs })), ...(mark === undefined ? {} : { mark }) };
  });
}

function candidateView(c: SlateCandidate, x: Recording | undefined, marks: readonly SlateMark[]): SlateCandidateView {
  const failed = x === undefined ? undefined : failureAt(x.work, x.outputs, c);
  const ready = x !== undefined && clipsOf(x, c) !== undefined;
  const about = c.source === "designed" ? c.description : c.about;
  return {
    id: c.id,
    source: c.source,
    name: candidateName(c),
    why: c.why,
    axis: c.axis,
    ...(about === undefined ? {} : { about }),
    state: ready ? "ready" : failed === undefined ? "waiting" : "failed",
    ...(failed === undefined || ready ? {} : { error: failed.failed }),
    ...(c.from === undefined ? {} : { keptFrom: c.from.slateId }),
    voices: voicesOf(c, x, marks),
  };
}

/** What a recording's own calls consumed. What it was handed was counted by the job that bought it. */
function creditsOf(x: Recording): { readonly used: number; readonly unread: number; readonly read: ReadonlySet<SlateRoundView["creditsRead"]> } {
  let used = 0;
  let unread = 0;
  const read = new Set<SlateRoundView["creditsRead"]>();
  for (const o of x.outputs.values()) {
    if ("failed" in o.value) {
      if (o.value["asked"] === true) {
        unread += 1;
        read.add("unread");
      }
    }
    else if ("read" in o.value) {
      const out = readOutput({ slate: x.work.slate, held: {} }, x.outputs, o.step, o.step.startsWith("design:") ? previewsOutputSchema : lineOutputSchema);
      used += out?.used ?? 0;
      if (out !== undefined) read.add(out.read);
      unread += out?.read === "unread" && out.dry !== true ? 1 : 0;
    }
  }
  return { used, unread, read };
}

function jobView(j: Job): NonNullable<SlateRoundView["job"]> {
  return { id: j.id, state: j.state, done: j.progress.done, total: j.progress.total, dry: j.mode.kind !== "live", ...(j.error === undefined ? {} : { error: j.error.message }) };
}

export function slateViewIn(r: Reader, ref: CastRef, slate: VoiceSlate): SlateRoundView {
  const all = recordingsIn(r, ref, slate.id);
  const last = all.at(-1);
  const marks = marksIn(r, ref, slate);
  const credits = all.map(creditsOf);
  return {
    slateId: slate.id,
    n: slate.n,
    at: slate.at,
    brief: slate.brief,
    lines: slate.lines,
    speech: slate.speech,
    ...(slate.after === undefined ? {} : { after: slate.after }),
    candidates: slate.candidates.map((c) => candidateView(c, last, marks)),
    bill: slateBill({ slate, held: heldIn(r, ref, slate, "live") }),
    ...(last === undefined ? {} : { job: jobView(last.job) }),
    creditsUsed: credits.reduce((n, c) => n + c.used, 0),
    creditsRead: (["unread", "subscription-delta", "character-cost-header"] as const).find((k) => credits.some((c) => c.read.has(k))) ?? "unread",
    unreadCalls: credits.reduce((n, c) => n + c.unread, 0),
  };
}

/** One slate as it stands: the newest, or the one named. */
export function slateRound(store: Store, ref: CastRef, slateId?: string): Result<SlateRoundView> {
  const r = store.read((x) => {
    const s = slateIn(x, ref, slateId);
    return s.ok ? ok(slateViewIn(x, ref, s.value)) : s;
  });
  return r.ok ? r.value : r;
}

/* ── The voice a pick names ───────────────────────────────────────────────── */

/** A recorded voice of a slate. A library voice can be cast as it is; a designed one must first be created. */
export type SlatePicked = {
  readonly slateId: string;
  /** The recording it was heard on. */
  readonly jobId: string;
  readonly dry: boolean;
  /** What its cast is written with. */
  readonly facts: VoiceFacts;
} & ({ readonly source: "library"; readonly voiceId: string } | { readonly source: "designed"; readonly generatedVoiceId: string; readonly description: string });

export function slatePickedIn(r: Reader, ref: CastRef, slateId: string, voiceId: string, name: string): Result<SlatePicked> {
  const s = slateIn(r, ref, slateId);
  if (!s.ok) return s;
  const c = s.value.candidates.find((x) => voiceIdsOf(x).includes(voiceId));
  if (c === undefined) return err("not-found", `voice: ${slateId} has no voice ${voiceId}`);
  const x = heardOn(recordingsIn(r, ref, slateId), s.value, voiceId);
  if (x === undefined) return err("refused", `voice: ${voiceId} has no finished clip`);
  const at = { slateId, jobId: x.job.id, dry: x.job.mode.kind !== "live" };
  if (c.source === "library") return ok({ ...at, source: "library", voiceId: c.voiceId, facts: c.voice });
  const p = readOutput(x.work, x.outputs, slateDesignStep(c.id), previewsOutputSchema)?.previews.find((k) => voiceId === `${c.id}-p${k.p}`);
  if (p === undefined) return err("not-found", `voice: ${voiceId} has no design to create it from`);
  return ok({ ...at, source: "designed", generatedVoiceId: p.generatedVoiceId, description: c.description, facts: designedFacts(name) });
}
