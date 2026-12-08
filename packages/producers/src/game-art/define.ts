import { z } from "zod";

import { parseAt, type Parsed } from "@gt/domain/door";
import { AppError, type Result } from "@gt/domain/errors";
import { estimateSchema } from "@gt/domain/estimate";
import { HUD_ORNAMENT_SLOTS, type HudOrnamentSlot } from "@gt/domain/gameLook";
import { gameLookSchema } from "@gt/domain/gameLook.schema";
import { POSES, type Pose } from "@gt/domain/gameStaging";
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
//   portrait:<roleId>:<pose>   (spark game-engine WP-D) a role's framed portrait in one pose, 1:1, against its sheet; the
//                              eye reads identity, one redraw on drift. Lands on the role, one per pose.
//
//   sample:<artId>             (S3 WP-L3) ONE screen drawn in a proposed art style: the variant's draw with the style's
//                              look words in place of the game's; lands on the art style, never on the screen.
//   ornament:<hudId>:<slot>    (S3 WP-L3) one of a HUD's three drawn parts (corner, frame, buttonPlate) on a plain
//                              ground for 9-slice use; lands on that HUD.
//
// THE LOOK A JOB DRAWS IN (S3 WP-L4) travels as `look`: the owner's picked art style at the ask - its id, name and
// words - which every sheet, plate and variant of the job is drawn in, and whose id each variant records (`artId`).
// Absent: the picked concept's words, as before an art style could be picked. A pick made after the receipt changes
// the next receipt, never a job already launched: the job draws what its receipt named.
//
//   sample:<artId> with no screenId   (WP-L4) a game with no screen yet: the concept drawn once in the style's words.
//
// A look item the game does not hold yet (the room shows stand-ins until a first act writes them down) travels as
// `seed`: the look as the room showed it at the ask, written down by the landing when the game still holds none.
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
export const portraitStep = (roleId: string, pose: Pose): string => `portrait:${roleId}:${pose}`;
export const sampleStep = (artId: string): string => `sample:${artId}`;
export const ornamentStep = (hudId: string, slot: HudOrnamentSlot): string => `ornament:${hudId}:${slot}`;

const id = z.string().min(1).max(80);

export const artRequestSchema = z
  .object({
    slug: z.string().min(2).max(64),
    receiptId: z.string().min(1).max(80),
    sheets: z.array(id).max(500),
    plates: z.array(id).max(500),
    variants: z.array(z.object({ screenId: id, variantId: id }).strict()).max(6000),
    /** Absent on a request made before portraits. `was`: the blob the pose held at the ask. */
    portraits: z.array(z.object({ roleId: id, pose: z.enum(POSES), was: z.string().regex(/^[a-f0-9]{64}$/).optional() }).strict()).max(500).optional(),
    by: id,
    estimates: z.object({ draw: estimateSchema }).strict(),
    look: z.object({ artId: id, name: z.string().min(1).max(200), words: z.string().min(1).max(4000) }).strict().optional(),
    sample: z.object({ artId: id, screenId: id.optional(), name: z.string().min(1).max(200), look: z.string().min(1).max(4000), seed: gameLookSchema.optional() }).strict().optional(),
    ornaments: z
      .object({ hudId: id, name: z.string().min(1).max(200), prompts: z.object({ corner: z.string().min(1).max(4000), frame: z.string().min(1).max(4000), buttonPlate: z.string().min(1).max(4000) }).strict(), seed: gameLookSchema.optional() })
      .strict()
      .optional(),
  })
  .strict();
export type ArtRequest = Parsed<z.output<typeof artRequestSchema>>;
export type PortraitAsk = NonNullable<ArtRequest["portraits"]>[number];

export const parseArtRequest = (raw: unknown): Result<ArtRequest> => parseAt("game art request", artRequestSchema, raw);

/** What is still missing, in order: sheets, plates, variants, portraits, then a sample and ornaments. Pure. */
export function artPlan(req: ArtRequest, outputs: Outputs): MissingStep[] {
  const est = req.estimates.draw;
  const orn = req.ornaments;
  const names = [
    ...req.sheets.map(sheetStep),
    ...req.plates.map(plateStep),
    ...req.variants.map((v) => variantStep(v.screenId, v.variantId)),
    ...(req.portraits ?? []).map((p) => portraitStep(p.roleId, p.pose)),
    ...(req.sample === undefined ? [] : [sampleStep(req.sample.artId)]),
    ...(orn === undefined ? [] : HUD_ORNAMENT_SLOTS.map((slot) => ornamentStep(orn.hudId, slot))),
  ];
  return names.filter((n) => !outputs.has(n)).map((name) => ({ name, estimate: est }));
}

/** The world, bound by lib/producers/gameArt.ts. */
export type ArtPorts = {
  readonly request: (job: Job) => Result<ArtRequest>;
  readonly sheet: (req: ArtRequest, roleId: string, ctx: StepContext) => Promise<StepOutcome>;
  readonly plate: (req: ArtRequest, locationId: string, ctx: StepContext) => Promise<StepOutcome>;
  readonly variant: (req: ArtRequest, screenId: string, variantId: string, ctx: StepContext) => Promise<StepOutcome>;
  readonly portrait: (req: ArtRequest, ask: PortraitAsk, ctx: StepContext) => Promise<StepOutcome>;
  readonly sample: (req: ArtRequest, ctx: StepContext) => Promise<StepOutcome>;
  readonly ornament: (req: ArtRequest, slot: HudOrnamentSlot, ctx: StepContext) => Promise<StepOutcome>;
};

const isSlot = (x: string | undefined): x is HudOrnamentSlot => (HUD_ORNAMENT_SLOTS as readonly (string | undefined)[]).includes(x);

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
      const portrait = kind === "portrait" ? req.value.portraits?.find((p) => p.roleId === a && p.pose === b) : undefined;
      if (portrait !== undefined) return ports.portrait(req.value, portrait, ctx);
      if (kind === "sample" && a !== undefined && a === req.value.sample?.artId) return ports.sample(req.value, ctx);
      if (kind === "ornament" && a !== undefined && a === req.value.ornaments?.hudId && isSlot(b)) return ports.ornament(req.value, b, ctx);
      return { kind: "fatal", code: "internal", message: `a game art job has no step ${step.name}` };
    },
  };
}
