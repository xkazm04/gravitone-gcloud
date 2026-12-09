import { z } from "zod";

import { parseAt } from "./door.ts";
import type { Result } from "./errors.ts";
import { BANK_ENTRY_RE, BANK_MAX, FRAMINGS, SHOT_TIMES, type Bank, type ShotCard } from "./gameBank.ts";

// THE PICTURE BANK'S DOOR (spark dating-sim WP-0): what lib/games/bank.ts reads and writes, and a shot card a live scene
// carries (./gameWorld.schema.ts).

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const count = z.number().int().min(0);

export const shotSchema = z.strictObject({
  locationId: id,
  roleIds: z.array(id).max(8),
  pose: z.string().min(1).max(20).optional(),
  framing: z.enum(FRAMINGS),
  time: z.enum(SHOT_TIMES).optional(),
  weather: z.string().min(1).max(20).optional(),
  action: z.string().trim().min(1).max(BANK_MAX.action),
});

const entry = z.strictObject({
  id: z.string().regex(BANK_ENTRY_RE),
  blobSha: z.string().regex(/^[a-f0-9]{64}$/),
  shot: shotSchema,
  prompt: z.string().min(1).max(BANK_MAX.prompt),
  at: z.string().min(10).max(40),
  uses: count,
  from: z.enum(["prepared", "live"]),
});

export const bankSchema = z.strictObject({
  slug: z.string().min(1).max(80),
  entries: z.array(entry).max(BANK_MAX.entries),
  stats: z.strictObject({ hits: count, draws: count, misses: count, savedSeconds: count }),
});

export const parseBank = (input: unknown): Result<Bank> => parseAt("game bank", bankSchema, input);
export const parseShot = (input: unknown): Result<ShotCard> => parseAt("shot card", shotSchema, input);
