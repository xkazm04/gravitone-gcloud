import type { BlobRef } from "@gt/domain/blob";
import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";
import { jobIdSchema } from "@gt/domain/ids";
import type { Job } from "@gt/domain/job";
import type { CreditRead, VoiceCandidate } from "@gt/domain/production";
import { queryEvents } from "@gt/kernel/events-query";
import { get, loadOutputs } from "@gt/kernel/job";
import type { Outputs } from "@gt/kernel/job-core";
import type { Store } from "@gt/kernel/store";
import { CREATE_STEP, designCalls, designOutputSchema, designStep, levelOutputSchema, levelStep, parseVoicesRequest, VOICES_REQUEST, type DesignOutput, type VoicesRequest, type VoicesRoundRequest } from "@gt/producers/production-voices/define";

import { blobRoute } from "../library/media.ts";

// WHAT A VOICES JOB WAS ASKED AND HOLDS, read back: a round of five designed voices, and the voice a create job made.
// ./productionVoices.ts makes them; a slate is read by ./voiceSlateRound.ts.

export function voicesRequestOf(store: Store, jobId: string): Result<VoicesRequest> {
  const page = queryEvents(store, { type: [VOICES_REQUEST], subject: { kind: "job", id: jobId }, limit: 1 });
  if (!page.ok) return page;
  const e = page.value.events[0];
  return e === undefined ? err("not-found", `job ${jobId} carries no voices request`) : parseVoicesRequest(e.data);
}

export type VoiceRound = {
  /** The job's state: `done` when every preview is levelled. */
  readonly state: Job["state"];
  readonly voices: readonly VoiceCandidate[];
  /** What the API said the round's calls consumed. */
  readonly creditsUsed: number;
  /** The weakest source among its calls; `unread` when a call could not be read, or the round was dry. */
  readonly creditsRead: CreditRead | "unread";
  /** Calls whose consumption could not be read, so `creditsUsed` is short by them. */
  readonly unreadCalls?: number;
  /** Stand-in previews: no vendor was called. */
  readonly dry?: true;
};

const servedUrl = (ref: BlobRef): string => blobRoute(ref.sha256, ref.mime) ?? `/api/blob/${ref.sha256}`;

/** The round as the job's outputs hold it, candidates in preview order. */
function roundFrom(req: VoicesRoundRequest, outputs: Outputs, state: Job["state"]): Result<VoiceRound> {
  const designs: DesignOutput[] = [];
  for (let k = 1; k <= designCalls(req.count); k += 1) {
    const raw = outputs.get(designStep(k))?.value;
    if (raw === undefined) continue;
    const d = parseAt(`${designStep(k)} output`, designOutputSchema, raw);
    if (!d.ok) return d;
    designs.push(d.value);
  }
  const voices: VoiceCandidate[] = [];
  for (let i = 1; i <= req.count; i += 1) {
    const raw = outputs.get(levelStep(i))?.value;
    if (raw === undefined) continue;
    const l = parseAt(`${levelStep(i)} output`, levelOutputSchema, raw);
    if (!l.ok) return l;
    voices.push({ id: `voice-${i}`, label: `Voice ${i}`, design: req.brief, preview: { url: servedUrl(l.value.blob), lufs: l.value.lufs } });
  }
  const unread = designs.filter((d) => d.read === "unread").length;
  const creditsRead: VoiceRound["creditsRead"] = unread > 0 || designs.length === 0 ? "unread" : designs.some((d) => d.read === "subscription-delta") ? "subscription-delta" : "character-cost-header";
  return ok({
    state,
    voices,
    creditsUsed: designs.reduce((n, d) => n + d.used, 0),
    creditsRead,
    ...(unread > 0 ? { unreadCalls: unread } : {}),
    ...(designs.some((d) => d.dry === true) ? { dry: true as const } : {}),
  });
}

/** What a round holds so far; S4 builds its `CastRound` from this. */
export function voiceRoundOf(store: Store, jobId: string): Result<VoiceRound> {
  const req = voicesRequestOf(store, jobId);
  if (!req.ok) return req;
  if (req.value.act !== "round") return err("refused", `voice: ${jobId} is not a design round`);
  const roundReq = req.value;
  const parsed = parseAt("job id", jobIdSchema, jobId);
  if (!parsed.ok) return parsed;
  const job = get(store, parsed.value);
  if (!job.ok) return job;
  const outputs = store.read((r) => loadOutputs(r, jobId));
  if (!outputs.ok) return outputs;
  return roundFrom(roundReq, outputs.value, job.value.job.state);
}

/** The vendor voice a finished create job made. */
export function createdVoiceOf(store: Store, jobId: string): Result<{ readonly voiceId: string; readonly dry: boolean }> {
  const outputs = store.read((r) => loadOutputs(r, jobId));
  if (!outputs.ok) return outputs;
  const out = outputs.value.get(CREATE_STEP)?.value;
  if (out === undefined || typeof out["voiceId"] !== "string") return err("not-found", `voice: ${jobId} has created no voice`);
  return ok({ voiceId: out["voiceId"], dry: out["dry"] === true });
}
