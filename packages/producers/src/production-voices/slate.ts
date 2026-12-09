import { z } from "zod";

import { blobRefSchema } from "@gt/domain/blob";
import { parseAt, type Parsed } from "@gt/domain/door";
import type { Estimate } from "@gt/domain/estimate";
import type { EventData } from "@gt/domain/event";
import { candidateName, DESIGN_PREVIEWS, designTextOf, voiceSlateSchema, type SlateBill, type SlateCandidate, type VoiceSlate } from "@gt/domain/voiceSlate";
import { charsOf } from "@gt/domain/voiceWords";
import type { MissingStep, Outputs } from "@gt/kernel/job-core";

// A SLATE'S RECORDING (spark game-engine WP-V) as the steps of one production-voices job (./define.ts is the producer):
//
//   read:<candidate>:<line>   one line in one library voice. One vendor call, its clip stored by the step that bought it.
//   design:<candidate>        one design call, its three previews stored by the step that bought them.
//   level:<candidate>         free: the candidate's clips brought to one level, by ONE gain read off its plain line.
//
// ONE FAILED CANDIDATE DOES NOT LOSE THE OTHERS: a failure that is the candidate's own is booked as that step's output
// (`{failed}`), the rest of that candidate is dropped from the plan, and the job goes on.
//
// NOTHING STORED IS BOUGHT AGAIN. A resumed job plans what it has not booked. A slate recorded again (after a failed
// candidate), and a later slate's anchors, carry the earlier job's outputs in `held`, under this job's step names: a step
// held is a step done.

export const readStep = (candidateId: string, line: number): string => `read:${candidateId}:${line}`;
export const slateDesignStep = (candidateId: string): string => `design:${candidateId}`;
export const slateLevelStep = (candidateId: string): string => `level:${candidateId}`;

/** The request's own half: the slate as proposed, and what an earlier job already bought of it. */
export const slateWorkFields = { slate: voiceSlateSchema, held: z.record(z.string(), z.record(z.string(), z.unknown())) };
export type SlateWork = { readonly slate: VoiceSlate; readonly held: { readonly [step: string]: EventData | undefined } };

const credits = { used: z.number().int().nonnegative(), read: z.enum(["character-cost-header", "subscription-delta", "unread"]), why: z.string().min(1).optional(), dry: z.literal(true).optional() };
export const lineOutputSchema = z.object({ clip: blobRefSchema, chars: z.number().int().positive(), ...credits }).strict();
export const previewsOutputSchema = z
  .object({ previews: z.array(z.object({ p: z.number().int().min(1).max(DESIGN_PREVIEWS), generatedVoiceId: z.string().min(1).max(200), blob: blobRefSchema }).strict()).min(1), ...credits })
  .strict();
/** A levelled clip: a line by its index, or a design's preview by its number. */
const levelled = z.object({ line: z.number().int().nonnegative().optional(), p: z.number().int().positive().optional(), blob: blobRefSchema, lufs: z.number() }).strict();
export const clipsOutputSchema = z.object({ clips: z.array(levelled).min(1), dry: z.literal(true).optional() }).strict();
/** `asked`: the vendor was called, so the failure may have cost something it did not report. */
export const failedOutputSchema = z.object({ failed: z.string().min(1), asked: z.literal(true).optional() }).strict();

export type LineOutput = Parsed<z.output<typeof lineOutputSchema>>;
export type PreviewsOutput = Parsed<z.output<typeof previewsOutputSchema>>;
export type ClipsOutput = Parsed<z.output<typeof clipsOutputSchema>>;
export type FailedOutput = Parsed<z.output<typeof failedOutputSchema>>;

/** A step's output: this job's, else the one an earlier job left it. */
export const outputAt = (w: SlateWork, outputs: Outputs, step: string): EventData | undefined => outputs.get(step)?.value ?? w.held[step];

/** An output through its schema; undefined when the step has none, or booked its candidate's failure. */
export function readOutput<S extends z.ZodType>(w: SlateWork, outputs: Outputs, step: string, schema: S): Parsed<z.output<S>> | undefined {
  const raw = outputAt(w, outputs, step);
  if (raw === undefined || "failed" in raw) return undefined;
  const r = parseAt(`${step} output`, schema, raw);
  if (!r.ok) throw r.error;
  return r.value;
}

/** The steps that buy a candidate's audio, in order. */
export const buySteps = (s: VoiceSlate, c: SlateCandidate): readonly string[] => (c.source === "library" ? s.lines.map((_, i) => readStep(c.id, i)) : [slateDesignStep(c.id)]);

/** Why a candidate has no clips; undefined while it may still get them, or has them. */
export function failureAt(w: SlateWork, outputs: Outputs, c: SlateCandidate): FailedOutput | undefined {
  for (const step of [...buySteps(w.slate, c), slateLevelStep(c.id)]) {
    const raw = outputAt(w, outputs, step);
    if (raw === undefined || !("failed" in raw)) continue;
    const r = parseAt(`${step} output`, failedOutputSchema, raw);
    if (!r.ok) throw r.error;
    return r.value;
  }
  return undefined;
}

/* ── The plan and its bill ────────────────────────────────────────────────── */

export const READ_SECONDS = 6;
export const DESIGN_SECONDS = 30;
const LEVEL_ESTIMATE: Estimate = { seconds: 3, usd: 0 };

/** What is still missing, candidate by candidate, so the first one is whole before the second is begun. Pure. */
export function slatePlan(w: SlateWork, outputs: Outputs, credit: string): MissingStep[] {
  const steps: MissingStep[] = [];
  for (const c of w.slate.candidates) {
    if (failureAt(w, outputs, c) !== undefined || outputAt(w, outputs, slateLevelStep(c.id)) !== undefined) continue;
    const seconds = c.source === "library" ? READ_SECONDS : DESIGN_SECONDS;
    for (const name of buySteps(w.slate, c)) if (outputAt(w, outputs, name) === undefined) steps.push({ name, estimate: { seconds, usd: null, unpricedReason: credit }, credit });
    steps.push({ name: slateLevelStep(c.id), estimate: LEVEL_ESTIMATE });
  }
  return steps;
}

/** What recording the slate would buy, beside what is held. A design is three readings of its text. */
export function slateBill(w: SlateWork): SlateBill {
  const designed = DESIGN_PREVIEWS * charsOf(designTextOf(w.slate));
  const candidates = w.slate.candidates.map((c) => {
    const whole = w.held[slateLevelStep(c.id)] !== undefined;
    const characters = whole ? 0 : c.source === "designed" ? (w.held[slateDesignStep(c.id)] === undefined ? designed : 0) : w.slate.lines.reduce((n, l, i) => (w.held[readStep(c.id, i)] === undefined ? n + charsOf(l.text) : n), 0);
    return { id: c.id, name: candidateName(c), characters };
  });
  return { candidates, characters: candidates.reduce((n, c) => n + c.characters, 0) };
}

/* ── What a later job is handed ───────────────────────────────────────────── */

/** An anchor keeps only the previews the owner kept. */
function only(c: SlateCandidate, raw: EventData): EventData {
  if (c.source === "library") return raw;
  const kept = (key: string): EventData => {
    const rows = raw[key];
    return Array.isArray(rows) ? { [key]: rows.filter((x) => typeof x === "object" && x !== null && "p" in x && c.previews.includes(Number(x.p))) } : {};
  };
  return { ...raw, ...kept("previews"), ...kept("clips") };
}

/** What `from` bought that `slate` needs, under `slate`'s step names: its own slate's outputs when it is recorded again,
 *  and its anchors' when it follows `from`. A failure is never handed on, so recording again tries it again. */
export function heldFrom(slate: VoiceSlate, from: SlateWork, outputs: Outputs): Readonly<Record<string, EventData>> {
  const held: Record<string, EventData> = {};
  for (const c of slate.candidates) {
    const was = from.slate.id === slate.id ? c.id : c.from?.slateId === from.slate.id ? c.from.candidateId : undefined;
    if (was === undefined) continue;
    for (const step of [...buySteps(slate, c), slateLevelStep(c.id)]) {
      const raw = outputAt(from, outputs, step.replace(c.id, was));
      if (raw !== undefined && !("failed" in raw)) held[step] = only(c, raw);
    }
  }
  return held;
}
