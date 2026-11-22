import { z } from "zod";

import { parseAt, type Parsed } from "@gt/domain/door";
import { AppError, type Result } from "@gt/domain/errors";
import { estimateSchema } from "@gt/domain/estimate";
import type { Job } from "@gt/domain/job";
import type { ResourceLane } from "@gt/domain/lane";
import type { MissingStep, Outputs, Producer, StepContext, StepOutcome } from "@gt/kernel/job-core";

// A GAME'S PICTURES (spark games WP3) as the steps of ONE kernel job on the Codex seat (seat.text, $0):
//
//   sheet:<roleId>             a role's invariant sheet, identity only, 1:1.
//   plate:<locationId>         a location's empty plate in the picked concept's look, 16:9.
//   variant:<screenId>:<vid>   one of a screen's variants, 16:9: image 1 the location's plate, images 2-3 the sheets of
//                              its two foreground roles; the eye reads it, one redraw on drift, the better one kept.
//
// The request names the work the receipt priced, sheets and plates first; a variant whose sheet or plate is still
// missing when it runs draws that first, inside the same step (the owner never manages sheets or plates). The plan is
// the missing outputs, and every act re-reads game.json before it draws: a killed job re-run draws nothing it holds.

export const GAME_ART = "game-art";
/** The event carrying an art job's request (subject: the job). */
export const ART_REQUEST = "game.art-requested";

export const sheetStep = (roleId: string): string => `sheet:${roleId}`;
export const plateStep = (locationId: string): string => `plate:${locationId}`;
export const variantStep = (screenId: string, variantId: string): string => `variant:${screenId}:${variantId}`;

const id = z.string().min(1).max(80);

export const artRequestSchema = z
  .object({
    slug: z.string().min(2).max(64),
    receiptId: z.string().min(1).max(80),
    sheets: z.array(id).max(500),
    plates: z.array(id).max(500),
    variants: z.array(z.object({ screenId: id, variantId: id }).strict()).max(6000),
    by: id,
    estimates: z.object({ draw: estimateSchema }).strict(),
  })
  .strict();
export type ArtRequest = Parsed<z.output<typeof artRequestSchema>>;

export const parseArtRequest = (raw: unknown): Result<ArtRequest> => parseAt("game art request", artRequestSchema, raw);

/** What is still missing, in order: sheets, plates, then variants. Pure. */
export function artPlan(req: ArtRequest, outputs: Outputs): MissingStep[] {
  const est = req.estimates.draw;
  const names = [...req.sheets.map(sheetStep), ...req.plates.map(plateStep), ...req.variants.map((v) => variantStep(v.screenId, v.variantId))];
  return names.filter((n) => !outputs.has(n)).map((name) => ({ name, estimate: est }));
}

/** The world, bound by lib/producers/gameArt.ts. */
export type ArtPorts = {
  readonly request: (job: Job) => Result<ArtRequest>;
  readonly sheet: (req: ArtRequest, roleId: string, ctx: StepContext) => Promise<StepOutcome>;
  readonly plate: (req: ArtRequest, locationId: string, ctx: StepContext) => Promise<StepOutcome>;
  readonly variant: (req: ArtRequest, screenId: string, variantId: string, ctx: StepContext) => Promise<StepOutcome>;
};

export function defineGameArt(lane: ResourceLane, ports: ArtPorts): Producer {
  const known = new Map<string, Result<ArtRequest>>();
  const requestOf = (job: Job): Result<ArtRequest> => {
    const held = known.get(job.id);
    if (held?.ok === true) return held;
    const read = ports.request(job);
    known.set(job.id, read);
    return read;
  };
  return {
    lane,
    async health(job) {
      if (job !== undefined) requestOf(job);
      return { ok: true };
    },
    plan(job, outputs) {
      const req = known.get(job.id) ?? requestOf(job);
      if (!req.ok) throw new AppError(req.error.code, req.error.message);
      return artPlan(req.value, outputs);
    },
    async perform(step, ctx) {
      const req = requestOf(ctx.job);
      if (!req.ok) return { kind: "fatal", code: req.error.code, message: req.error.message };
      const [kind, a, b] = step.name.split(":");
      if (kind === "sheet" && a !== undefined) return ports.sheet(req.value, a, ctx);
      if (kind === "plate" && a !== undefined) return ports.plate(req.value, a, ctx);
      if (kind === "variant" && a !== undefined && b !== undefined) return ports.variant(req.value, a, b, ctx);
      return { kind: "fatal", code: "internal", message: `a game art job has no step ${step.name}` };
    },
  };
}
