import { z } from "zod";

// A PRODUCTION'S MIX (spark audio-control, 2026-12-13): the operator's or an agent's hand on the sound of a /scout
// production's cut - each voice line and each placed sound effect with its own level, side, timing nudge, mute and
// cleanup preset, and the production's duck, bed level and loudness target.
//
// THE ABSENT-VALUE RULE. An omitted key means "automatic": the value the cut used before a mix existed (the dub lay's
// arm d, lib/cut/dialogueMix.ts). Never null, never 0-as-default. So a production with no mix, or a mix of empty clips,
// renders byte-identically to the cut before this spark. `gainDb` is RELATIVE to the automatic level (0 = unchanged).
//
// The record lives on the production (`productions.mix`, kernel migration 5), written by setMixIn with one
// `production.mix` ledger event per write; it is rewritten in place, the events are the history.

/** The cleanup chain a clip is put through. `scene` is arm d (tone + small room), the line default, never re-tuned;
 *  `natural` is no tone and no room, the effect default; `distant` is arm d's off-screen reading. */
export const MIX_PRESETS = ["scene", "dry", "distant", "radio", "deessed", "natural"] as const;
export type MixPreset = (typeof MIX_PRESETS)[number];
export const MIX_CLIP_KINDS = ["line", "sfx"] as const;
export type MixClipKind = (typeof MIX_CLIP_KINDS)[number];

/** The bounds every writer (screen, MCP, CLI) is held to. */
export const MIX_LIMITS = {
  gainDb: { min: -24, max: 12 },
  pan: { min: -1, max: 1 },
  offsetMs: { min: -2000, max: 2000 },
  startS: { min: 0, max: 600 },
  duckRatio: { min: 1, max: 20 },
  duckAttackMs: { min: 1, max: 200 },
  duckReleaseMs: { min: 50, max: 2000 },
  bedDb: { min: -30, max: 0 },
  lufs: { min: -24, max: -10 },
  tpDb: { min: -3, max: -0.5 },
  clips: 32,
} as const;

const L = MIX_LIMITS;
/** `line:<roleId>` for a cast role's line, `sfx:<n>` for a placed effect. */
export const MIX_CLIP_ID_RE = /^(line:[A-Za-z0-9_.:-]{1,120}|sfx:[0-9]{1,4})$/;

export const mixClipSchema = z
  .object({
    id: z.string().regex(MIX_CLIP_ID_RE),
    kind: z.enum(MIX_CLIP_KINDS),
    /** A line's cast role. */
    roleId: z.string().min(1).max(120).optional(),
    /** An effect's sound-store take (lib/sound, kind sfx). */
    takeId: z.string().min(1).max(80).optional(),
    /** An effect's start on the cut clock (required for sfx); a line's is measured and absent here. */
    startS: z.number().min(L.startS.min).max(L.startS.max).optional(),
    offsetMs: z.number().int().min(L.offsetMs.min).max(L.offsetMs.max).optional(),
    gainDb: z.number().min(L.gainDb.min).max(L.gainDb.max).optional(),
    /** -1 left .. 1 right, constant power. Absent: automatic (a line from its speaker's x, centre today). */
    pan: z.number().min(L.pan.min).max(L.pan.max).optional(),
    mute: z.boolean().optional(),
    preset: z.enum(MIX_PRESETS).optional(),
  })
  .strict()
  .refine((c) => (c.kind === "line" ? c.roleId !== undefined && c.takeId === undefined && c.startS === undefined : c.takeId !== undefined && c.startS !== undefined && c.roleId === undefined), { message: "a line names its roleId; an effect names its takeId and startS" })
  .refine((c) => (c.kind === "line" ? c.id === `line:${c.roleId ?? ""}` : c.id.startsWith("sfx:")), { message: "a clip id is line:<roleId> or sfx:<n>" });
export type MixClip = z.output<typeof mixClipSchema>;

export const mixDuckSchema = z.object({ ratio: z.number().min(L.duckRatio.min).max(L.duckRatio.max), attackMs: z.number().min(L.duckAttackMs.min).max(L.duckAttackMs.max), releaseMs: z.number().min(L.duckReleaseMs.min).max(L.duckReleaseMs.max) }).strict();
export const mixLoudnessSchema = z.object({ lufs: z.number().min(L.lufs.min).max(L.lufs.max), tpDb: z.number().min(L.tpDb.min).max(L.tpDb.max) }).strict();
export const mixBusSchema = z.object({ duck: mixDuckSchema.optional(), bedDb: z.number().min(L.bedDb.min).max(L.bedDb.max).optional(), loudness: mixLoudnessSchema.optional() }).strict();
export type MixBus = z.output<typeof mixBusSchema>;

export const productionMixSchema = z
  .object({ clips: z.array(mixClipSchema).max(L.clips), bus: mixBusSchema, updatedAt: z.string().min(1), updatedBy: z.string().min(1) })
  .strict()
  .refine((m) => new Set(m.clips.map((c) => c.id)).size === m.clips.length, { message: "a clip id appears once" });
export type ProductionMix = z.output<typeof productionMixSchema>;

/** A write: clips merged by id (a key present replaces that key; to return a key to automatic, list it in `reset`),
 *  clips removed by id, the bus merged key by key (`bus: { duck: undefined }` is not a reset - use `resetBus`). */
export const mixPatchSchema = z
  .object({
    clips: z.array(mixClipSchema).max(L.clips).optional(),
    reset: z.array(z.object({ id: z.string().regex(MIX_CLIP_ID_RE), keys: z.array(z.enum(["offsetMs", "gainDb", "pan", "mute", "preset"])).min(1) }).strict()).max(L.clips).optional(),
    remove: z.array(z.string().regex(MIX_CLIP_ID_RE)).max(L.clips).optional(),
    bus: mixBusSchema.optional(),
    resetBus: z.array(z.enum(["duck", "bedDb", "loudness"])).optional(),
  })
  .strict();
export type MixPatch = z.output<typeof mixPatchSchema>;

/** The event a mix write appends (subject: the production). */
export const MIX_EVENT = "production.mix";

/* ── The read model (resolveMixPlan, lib/producers/productionMix.ts): what the screen plays and an agent reads ── */

/** One clip as the cut would lay it: every automatic value resolved, every override shown beside it. */
export type MixPlanClip = {
  readonly id: string;
  readonly kind: MixClipKind;
  /** The role's name, or the effect's prompt. */
  readonly name: string;
  /** A served address (/api/blob/<sha>?type=<mime>) the browser plays. */
  readonly href: string;
  /** Where its first sound lands on the cut clock, offsetMs included. */
  readonly startS: number;
  /** Seconds cut from the file's head (a line's measured leading silence); 0 for an effect. */
  readonly trimS: number;
  readonly durS: number;
  /** The automatic level (dB) the cut applies before the clip's own gainDb; undefined when it could not be measured. */
  readonly autoGainDb?: number;
  readonly gainDb: number;
  readonly pan: number;
  readonly offsetMs: number;
  readonly mute: boolean;
  readonly preset: MixPreset;
};

export type MixPlan = {
  readonly productionId: string;
  readonly clips: readonly MixPlanClip[];
  /** Every bus value resolved: the overrides, else the automatic ones. */
  readonly bus: { readonly duck: { readonly ratio: number; readonly attackMs: number; readonly releaseMs: number }; readonly bedDb: number; readonly loudness: { readonly lufs: number; readonly tpDb: number } };
  /** The bed or track under the picture. */
  readonly music?: { readonly href: string; readonly kind: "bed" | "track" };
  /** The latest non-dry cut's assembled picture, the base a remix re-lays; absent before the first such cut. */
  readonly picture?: { readonly href: string; readonly durationS: number; readonly cutId: string };
  /** Why a remix is refused right now (assembling, a dry base, no base); absent when it may run. */
  readonly remixRefusal?: string;
  /** The mix record as stored; absent before the first write. */
  readonly mix?: ProductionMix;
};
