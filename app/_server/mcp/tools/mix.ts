import { z } from "zod";

import { ok, type Result } from "@gt/domain/errors";
import { RECEIPT_MODES } from "@gt/domain/produce";
import { productionIdSchema } from "@gt/domain/production";
import { MIX_LIMITS, MIX_PRESETS, mixPatchSchema } from "@gt/domain/production.mix";
import { dryOnlyFrom } from "@gt/kernel/dryrun";

import { defineOp, READS, WRITES, type McpToolSpec, type Obj, type ToolCtx } from "../op.ts";

// A /SCOUT PRODUCTION'S MIX ON THE AGENT DOOR (spark audio-control WP3): `gt_mix` with four ops, or one tool each
// (`gt_mix_read`, `gt_mix_set`, `gt_mix_place`, `gt_mix_remix`). They are the lib functions the screen's Server Actions
// call (lib/producers/productionMix.ts: resolveMixPlan, sfxCandidates, writeMix, placeSfx, requestRemix) with the
// token's actor, so an agent's write is one `production.mix` event like the operator's, held to the same bounds.
//
// NOTHING HERE SPENDS. A remix is local ffmpeg over the latest non-dry cut's assembled picture, $0; it answers its
// receipt without a token and launches with one, and the remix lands as a cut waiting for the operator's Board verdict
// (superseding the cut that waited there). Any refusal (the stage, an assembling cut, a dry base, the kernel's
// live-arming rule for this actor) is the door's sentence, verbatim.

const VIEW = "/scout/productions";
const L = MIX_LIMITS;
const productionId = productionIdSchema;
const lib = () => import("../../../../lib/producers/productionMix.ts");
const storeOf = (ctx: ToolCtx) => ctx.deps.store();
const view = (id: string): string => `${VIEW}?from=${encodeURIComponent(id)}`;
const answered = <T extends object>(r: Result<T>, id: string): Result<Obj> => (r.ok ? ok({ ...r.value, view: view(id) }) : r);

export const MIX_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: "mix",
    op: "read",
    title: "Production mix",
    description: "A production's mix as the cut lays it: each line and effect's start, length, auto and set level, pan, nudge, mute, preset; the bus (duck, bed, LUFS/TP); the picture a remix re-lays or why not; placeable effects.",
    input: z.object({ productionId }).strict(),
    annotations: READS,
    writes: false,
    run: async ({ productionId: id }, ctx) => {
      const s = storeOf(ctx);
      if (!s.ok) return s;
      const { resolveMixPlan, sfxCandidates } = await lib();
      const plan = await resolveMixPlan(s.value, id);
      if (!plan.ok) return plan;
      const sfx = await sfxCandidates(40);
      if (!sfx.ok) return sfx;
      return ok({ plan: plan.value, sfx: sfx.value, view: view(id) });
    },
  }),
  defineOp({
    family: "mix",
    op: "set",
    title: "Write the mix",
    description: "Write a production's mix, $0: clips merged by id (gainDb, pan, offsetMs, mute, preset), reset keys to automatic, remove clips, the bus merged (duck, bedDb, loudness) or reset. An omitted key is automatic.",
    input: mixPatchSchema.extend({ productionId }),
    annotations: WRITES,
    writes: true,
    run: async ({ productionId: id, ...patch }, ctx) => {
      const s = storeOf(ctx);
      if (!s.ok) return s;
      const r = await (await lib()).writeMix(s.value, id, patch, ctx.agent.actor);
      return r.ok ? ok({ mix: r.value, view: view(id) }) : r;
    },
  }),
  defineOp({
    family: "mix",
    op: "place",
    title: "Place an effect",
    description: "Place a sound-store effect (gt_mix read lists them) on a production's cut clock at startS seconds, $0: a new sfx:<n> clip with its own level, pan and preset. Answers its clip id and the mix.",
    input: z
      .object({
        productionId,
        takeId: z.string().min(1).max(80),
        startS: z.number().min(L.startS.min).max(L.startS.max),
        gainDb: z.number().min(L.gainDb.min).max(L.gainDb.max).optional(),
        pan: z.number().min(L.pan.min).max(L.pan.max).optional(),
        preset: z.enum(MIX_PRESETS).optional(),
      })
      .strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ productionId: id, ...input }, ctx) => {
      const s = storeOf(ctx);
      if (!s.ok) return s;
      return answered(await (await lib()).placeSfx(s.value, id, input, ctx.agent.actor), id);
    },
  }),
  defineOp({
    family: "mix",
    op: "remix",
    title: "Remix over the last cut",
    description: "Re-lay a production's sound over its latest non-dry cut's picture with the mix, local ffmpeg, $0. Without token: the receipt; with its token: the launch (job id, cut id). The remix waits on the Board.",
    input: z.object({ productionId, token: z.string().min(1).max(200).optional(), mode: z.enum(RECEIPT_MODES).optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ productionId: id, token, mode }, ctx) => {
      const s = storeOf(ctx);
      if (!s.ok) return s;
      const actor = ctx.agent.actor;
      const r = await (await lib()).requestRemix(s.value, { id, mode: mode ?? "live", by: actor.id, actor, dryOnly: dryOnlyFrom(process.env), ...(token === undefined ? {} : { token }) });
      if (!r.ok) return r;
      const l = r.value;
      if (l.kind === "launched") return ok({ jobId: l.jobId, cutId: l.cutId, receipt: l.receipt, view: view(id) });
      return ok({ receipt: l.kind === "stale" ? l.fresh : l.receipt, stale: l.kind === "stale", view: view(id) });
    },
  }),
];
