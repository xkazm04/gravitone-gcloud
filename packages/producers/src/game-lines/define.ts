import { z } from "zod";

import { parseAt, type Parsed } from "@gt/domain/door";
import { AppError, type Result } from "@gt/domain/errors";
import { estimateSchema } from "@gt/domain/estimate";
import type { Job } from "@gt/domain/job";
import type { ResourceLane } from "@gt/domain/lane";
import { voiceSettingsSchema } from "@gt/domain/voiceCast";
import type { MissingStep, Outputs, Producer, StepContext, StepOutcome } from "@gt/kernel/job-core";

// A GAME'S SPOKEN LINES (spark games WP3) as the steps of ONE kernel job on cloud.elevenlabs: `line:<screenId>:<lineId>`,
// one take of one line in its role's or the narrator's cast voice (an uncast narrator's: the catalog narration voice), on
// the engine and settings that voice was cast on (WP-V; eleven_v3 where the cast names none), the line's direction as tags. The request carries each line's words AS PRICED: a line edited after the receipt is not
// spoken from the new words on the old price, its step says so and books nothing. Each unit is priced by its own
// characters (the vendor bills characters); the plan is the missing outputs, so a resumed job speaks nothing twice.

export const GAME_LINES = "game-lines";
/** The event carrying a lines job's request (subject: the job). */
export const LINES_REQUEST = "game.lines-requested";

export const lineStep = (screenId: string, lineId: string): string => `line:${screenId}:${lineId}`;

const id = z.string().min(1).max(80);

const unitSchema = z
  .object({
    screenId: id,
    lineId: id,
    roleId: id,
    voiceId: z.string().min(1).max(80),
    /** The cast's own engine and settings; absent = eleven_v3 on the vendor's settings. */
    model: z.string().min(1).max(64).optional(),
    settings: voiceSettingsSchema.optional(),
    text: z.string().min(1).max(400),
    direction: z.string().min(1).max(120).optional(),
    /** Characters the vendor bills: the text as sent, tags included. */
    chars: z.number().int().positive(),
    estimate: estimateSchema,
  })
  .strict();

export const linesRequestSchema = z
  .object({
    slug: z.string().min(2).max(64),
    receiptId: z.string().min(1).max(80),
    lines: z.array(unitSchema).min(1).max(24_000),
    by: id,
  })
  .strict();
export type LinesRequest = Parsed<z.output<typeof linesRequestSchema>>;
export type LineUnit = LinesRequest["lines"][number];

export const parseLinesRequest = (raw: unknown): Result<LinesRequest> => parseAt("game lines request", linesRequestSchema, raw);

/** Why an unpriced line may still run under a USD ceiling. */
export const LINE_CREDIT = "ElevenLabs credits, read from the API per call";

/** What is still missing, in request order. Pure. */
export function linesPlan(req: LinesRequest, outputs: Outputs): MissingStep[] {
  return req.lines
    .map((l) => ({ name: lineStep(l.screenId, l.lineId), estimate: l.estimate }))
    .filter((s) => !outputs.has(s.name))
    .map((s) => (s.estimate.usd === null ? { ...s, credit: LINE_CREDIT } : s));
}

/** The world, bound by lib/producers/gameLines.ts. */
export type LinesPorts = {
  readonly request: (job: Job) => Result<LinesRequest>;
  readonly line: (req: LinesRequest, unit: LineUnit, ctx: StepContext) => Promise<StepOutcome>;
  readonly health: (job?: Job) => Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }>;
};

export function defineGameLines(lane: ResourceLane, ports: LinesPorts): Producer {
  const known = new Map<string, Result<LinesRequest>>();
  const requestOf = (job: Job): Result<LinesRequest> => {
    const held = known.get(job.id);
    if (held?.ok === true) return held;
    const read = ports.request(job);
    known.set(job.id, read);
    return read;
  };
  return {
    lane,
    health(job) {
      if (job !== undefined) requestOf(job);
      return ports.health(job);
    },
    plan(job, outputs) {
      const req = known.get(job.id) ?? requestOf(job);
      if (!req.ok) throw new AppError(req.error.code, req.error.message);
      return linesPlan(req.value, outputs);
    },
    async perform(step, ctx) {
      const req = requestOf(ctx.job);
      if (!req.ok) return { kind: "fatal", code: req.error.code, message: req.error.message };
      const unit = req.value.lines.find((l) => lineStep(l.screenId, l.lineId) === step.name);
      if (unit === undefined) return { kind: "fatal", code: "internal", message: `a game lines job has no step ${step.name}` };
      return ports.line(req.value, unit, ctx);
    },
  };
}
