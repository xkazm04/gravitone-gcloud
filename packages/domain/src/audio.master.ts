import { z } from "zod";

import { parseAt, type Parsed } from "./door.ts";
import type { Result } from "./errors.ts";
import { MASTER_RECIPES, type MasterMeasure, type MasterRecipe } from "./release.ts";

// THE MASTER VERB'S ANSWER (spark audio-distribution, S1): what pipeline/audio/master.py says it did to
// one file under one universal recipe. The recipe is the whole request - the owner's "one click" ruling
// (./release.ts MASTER_RECIPES) - so nothing here carries a setting; the numbers that matter are the
// file's before and after, measured by the sidecar's own meter (BS.1770-4 integrated, 4x true peak,
// EBU Tech 3342 LRA), `after` on the file as written.

const measureSchema = z.strictObject({ lufs: z.number(), truePeakDb: z.number(), lra: z.number().min(0) });

/** The sidecar's `master --json` answer (last stdout line). Extra keys are refused: a drifted verb is a red door. */
export const masterAnswerSchema = z.strictObject({
  ok: z.literal(true),
  recipe: z.enum(MASTER_RECIPES),
  input: z.string().min(1),
  output: z.string().min(1),
  before: measureSchema,
  after: measureSchema,
  ms: z.number().int().nonnegative(),
  /** The limiter's deepest gain reduction in dB; 0 when no frame reached the ceiling. */
  limitDb: z.number().nonnegative(),
  /** Gain-and-limit passes it took to land loudness and ceiling together. */
  passes: z.number().int().positive(),
  /** What a tone chain's EQ aimed at (spark audio-compose-unify S2): the recipe's own curve file, or the mean shape of
   *  `n` reference files (`cached`: that curve was read from its cache, not measured again). Absent: a chain with no curve. */
  target: z
    .discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("recipe"), name: z.string().min(1) }),
      z.strictObject({ kind: z.literal("files"), n: z.number().int().positive(), cached: z.boolean() }),
    ])
    .optional(),
});

export type MasterTarget = { readonly kind: "recipe"; readonly name: string } | { readonly kind: "files"; readonly n: number; readonly cached: boolean };

export interface MasterResult {
  readonly recipe: MasterRecipe;
  readonly input: string;
  readonly output: string;
  readonly before: MasterMeasure;
  readonly after: MasterMeasure;
  readonly ms: number;
  readonly limitDb: number;
  readonly passes: number;
  readonly target?: MasterTarget;
}

/* ── the audio-master job (spark audio-compose-unify S2, lib/producers/audioMaster.ts) ──────────────────────── */

// One take mastered into a new version stacked on it. Three events, each about the SOURCE take (subject
// `{ kind: "take", id }`), so the master stage reads one take's history with one indexed query: the request rides
// beside the enqueue (its `runId` is the job's), `made` is written when the version is filed, `kept` when the person
// chose. Their data is held here, at the one door every reader and the producer use.

export const AUDIO_MASTER_EVENTS = { requested: "audio.master.requested", made: "audio.master.made", kept: "audio.master.kept" } as const;

const takeId = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const runId = z.string().min(1).max(160);

/** The house genre's average of `n` (>= 3) kept local files, or the Misu Vol 2 album shape and why. */
export const masterReferenceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("genre"), genre: z.string().min(1).max(80), n: z.number().int().min(3) }),
  z.strictObject({ kind: z.literal("misu"), reason: z.enum(["no house genre", "under three local files"]) }),
]);
export type MasterReferenceRecord = z.output<typeof masterReferenceSchema>;

export const audioMasterRequestSchema = z.strictObject({ runId, takeId, recipe: z.enum(MASTER_RECIPES), by: z.string().min(1).max(200) });
export type AudioMasterRequest = z.output<typeof audioMasterRequestSchema>;

const level = z.strictObject({ lufs: z.number(), dbtp: z.number() });
export const audioMasterMadeSchema = z.strictObject({
  runId,
  takeId,
  masterId: takeId,
  recipe: z.enum(MASTER_RECIPES),
  reference: masterReferenceSchema,
  before: level,
  after: level,
  basis: z.literal("integrated, whole file"),
});
export type AudioMasterMade = z.output<typeof audioMasterMadeSchema>;

export const audioMasterKeptSchema = z.strictObject({ takeId, masterId: takeId, choice: z.enum(["master", "original"]) });
export type AudioMasterKept = z.output<typeof audioMasterKeptSchema>;

export const parseAudioMasterRequest = (raw: unknown): Result<Parsed<AudioMasterRequest>> => parseAt("audio-master request", audioMasterRequestSchema, raw);
export const parseAudioMasterMade = (raw: unknown): Result<Parsed<AudioMasterMade>> => parseAt("audio-master made", audioMasterMadeSchema, raw);
export const parseAudioMasterKept = (raw: unknown): Result<Parsed<AudioMasterKept>> => parseAt("audio-master kept", audioMasterKeptSchema, raw);
