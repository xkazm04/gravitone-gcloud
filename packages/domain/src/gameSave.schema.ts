import { z } from "zod";

import { parseAt } from "./door.ts";
import { err, type Result } from "./errors.ts";
import { GAME_SLUG_RE } from "./game.schema.ts";
import { SAVE_SLOT_RE, type GameSave, type Prefs, type Profile } from "./gameSave.ts";

// THE SAVE'S DOOR (spark game-engine E1-1). A save, a profile and the preferences come from a browser's own storage or
// from a file the player chose. One written by a newer player is refused by its version, never half-read.

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const screenId = z.string().regex(/^s-[0-9]{1,5}$/);
const at = z.string().min(10).max(40);
const value = z.union([z.boolean(), z.number().finite(), z.string().max(64)]);
const slug = z.string().regex(GAME_SLUG_RE);
const keys = z.array(z.string().min(1).max(160)).max(100_000);
const unit = z.number().finite().min(0).max(1);

const step = z.strictObject({
  screen: screenId,
  flags: z.record(id, value),
  via: z.union([z.strictObject({ choice: id, label: z.string().min(1).max(200) }), z.strictObject({ route: id })]).optional(),
});

export const gameSaveSchema = z.strictObject({
  v: z.literal(1),
  slug,
  rev: at,
  slot: z.string().regex(SAVE_SLOT_RE),
  at,
  playMs: z.number().int().min(0),
  screenId,
  play: z.strictObject({ walk: z.array(step).min(1).max(20_000), lineId: id.optional(), future: z.array(id).max(20_000) }),
});
export const profileSchema = z.strictObject({ v: z.literal(1), slug, lines: keys, screens: keys, choices: keys, endings: keys });
export const prefsSchema = z.strictObject({
  v: z.literal(1),
  textSpeed: z.number().finite().min(0).max(400),
  autoSpeed: z.number().finite().min(0.25).max(4),
  auto: z.boolean(),
  skipUnseen: z.boolean(),
  volumes: z.strictObject({ main: unit, music: unit, sfx: unit, voice: unit }),
  duck: z.boolean(),
  motion: z.enum(["system", "full", "reduced"]),
  textSize: z.number().finite().min(0.8).max(2),
  contrast: z.enum(["normal", "high"]),
  noTimeLimit: z.boolean(),
});

function versioned<T>(what: string, schema: z.ZodType<T>, input: unknown): ReturnType<typeof parseAt<typeof schema>> | Result<never> {
  const v: unknown = typeof input === "object" && input !== null ? Reflect.get(input, "v") : undefined;
  if (typeof v === "number" && v > 1) return err("unavailable", `${what}: written by a newer version of the player (${v}); this one reads 1`);
  return parseAt(what, schema, input);
}

// `Parsed` reads a record's values as optional; the door has dropped every undefined, so the flags are whole.
export const parseGameSave = (input: unknown): Result<GameSave> => versioned("game save", gameSaveSchema, input) as Result<GameSave>;
export const parseProfile = (input: unknown): Result<Profile> => versioned("game profile", profileSchema, input);
export const parsePrefs = (input: unknown): Result<Prefs> => versioned("game preferences", prefsSchema, input);
