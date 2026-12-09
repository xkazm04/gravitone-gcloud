import { z } from "zod";

import { parseAt } from "./door.ts";
import type { Result } from "./errors.ts";
import { GAME_MAX } from "./game.ts";
import { DICE, MECHANICS_MAX, ODDS, type GameMechanics } from "./gameMechanics.ts";

// A GAME'S MECHANICS ON THE DOOR (spark game-mechanics WP-0), as ./game.schema.ts admits them under `mechanics`.
// Shapes and limits only: whether a check's stat is an int flag or a trust flag's role exists needs the whole game, and
// ./gameValidate.ts says so as findings. A mechanic switched off is its key omitted, so every key here is optional.

const bands = z
  .array(z.strictObject({ upTo: z.number().finite().gt(0).max(1), word: z.string().trim().min(1).max(GAME_MAX.bandWord) }))
  .min(MECHANICS_MAX.bandsMin)
  .max(MECHANICS_MAX.bandsMax)
  .refine((bs) => bs.every((b, i) => i === 0 || b.upTo > (bs[i - 1]?.upTo ?? 0)), { message: "odds bands ascend" })
  .refine((bs) => bs.at(-1)?.upTo === 1, { message: "the last odds band reaches 1" });

export const gameMechanicsSchema = z.strictObject({
  counters: z.strictObject({ notices: z.boolean() }).optional(),
  trust: z.strictObject({ notices: z.boolean() }).optional(),
  checks: z.strictObject({ dice: z.enum(DICE), odds: z.enum(ODDS), bands }).optional(),
  flowchart: z.strictObject({ marks: z.boolean(), playFrom: z.boolean() }).optional(),
  live: z.strictObject({ turnsMax: z.number().int().min(1).max(GAME_MAX.liveTurns) }).optional(),
});

export function parseGameMechanics(input: unknown): Result<GameMechanics> {
  return parseAt("game mechanics", gameMechanicsSchema, input);
}
