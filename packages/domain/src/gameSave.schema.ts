import { array, boolean, enum as zEnum, gte, int, literal, looseObject, lte, maxLength, minLength, number, optional, record, refine, regex, strictObject, string, union, type ZodMiniType } from "zod/mini";

import { parseAt, parseJsonAt } from "./door.ts";
import { err, type Result } from "./errors.ts";
import { GAME_SLUG_RE } from "./game.ts";
import { SAVE_SLOT_RE, type GameSave, type Prefs, type Profile } from "./gameSave.ts";

// THE SAVE'S DOOR (spark game-engine E1-1). A save, a profile and the preferences come from a browser's own storage or
// from a file the player chose. One written by a newer player is refused by its version, never half-read.
//
// zod/mini, not classic zod: this door runs in the player's browser. Classic zod here, even loaded late, also grew the
// studio pages that share zod's core by 6.5 KB gzip each (measured 2026-12-08). So nothing here may import game.schema.ts.

const like = (re: RegExp) => string().check(regex(re));
const text = (min: number, max: number) => string().check(minLength(min), maxLength(max));
const within = (min: number, max: number) => number().check(gte(min), lte(max));

const id = like(/^[a-z0-9][a-z0-9_-]{0,63}$/);
// A live world's scenes are `l-<n>` (./gameWorld.ts LIVE_SCREEN_RE), held in the run the save names.
const screenId = like(/^(s-[0-9]{1,5}|l-[0-9]{1,4})$/);
const at = text(10, 40);
const value = union([boolean(), number(), text(0, 64)]);
const slug = like(GAME_SLUG_RE);
const keys = array(text(1, 160)).check(maxLength(100_000));
const unit = within(0, 1);

const roll = strictObject({ value: optional(int()), ok: boolean() });
// A future roll's key is the walk index its step stood at, written as JSON writes a number key.
const rolls = record(string().check(regex(/^(0|[1-9]\d{0,4})$/)), roll).check(refine((r) => Object.keys(r).length <= 20_000, "at most 20000 rolls"));
const step = strictObject({
  screen: screenId,
  flags: record(id, value),
  via: optional(union([strictObject({ choice: id, label: text(1, 200), roll: optional(roll), moves: optional(array(strictObject({ flag: id, op: literal("add"), value: int() })).check(maxLength(8))) }), strictObject({ route: id })])),
});

export const gameSaveSchema = strictObject({
  v: literal(1),
  slug,
  rev: at,
  slot: like(SAVE_SLOT_RE),
  at,
  playMs: int().check(gte(0)),
  screenId,
  play: strictObject({ walk: array(step).check(minLength(1), maxLength(20_000)), lineId: optional(id), future: array(id).check(maxLength(20_000)), rolls: optional(rolls) }),
  run: optional(like(/^r-[0-9a-z]{6,24}$/)),
});
export const profileSchema = strictObject({ v: literal(1), slug, lines: keys, screens: keys, choices: keys, endings: keys });
export const prefsSchema = strictObject({
  v: literal(1),
  textSpeed: within(0, 400),
  autoSpeed: within(0.25, 4),
  auto: boolean(),
  skipUnseen: boolean(),
  volumes: strictObject({ main: unit, music: unit, sfx: unit, voice: unit }),
  duck: boolean(),
  motion: zEnum(["system", "full", "reduced"]),
  textSize: within(0.8, 2),
  contrast: zEnum(["normal", "high"]),
  noTimeLimit: boolean(),
  waitVoice: optional(boolean()),
  roleVolumes: optional(record(id, within(0, 10)).check(refine((r) => Object.keys(r).length <= 24, "at most 24 role volumes"))),
  box: optional(within(0, 10)),
  plainFont: optional(boolean()),
  notices: optional(boolean()),
});

function versioned<T>(what: string, schema: ZodMiniType<T>, input: unknown): ReturnType<typeof parseAt<typeof schema>> | Result<never> {
  const v: unknown = typeof input === "object" && input !== null ? Reflect.get(input, "v") : undefined;
  if (typeof v === "number" && v > 1) return err("unavailable", `${what}: written by a newer version of the player (${v}); this one reads 1`);
  return parseAt(what, schema, input);
}

// `Parsed` reads a record's values as optional; the door has dropped every undefined, so the flags (and a pref's
// roleVolumes) are whole.
export const parseGameSave = (input: unknown): Result<GameSave> => versioned("game save", gameSaveSchema, input) as Result<GameSave>;
export const parseProfile = (input: unknown): Result<Profile> => versioned("game profile", profileSchema, input);
export const parsePrefs = (input: unknown): Result<Prefs> => versioned("game preferences", prefsSchema, input) as Result<Prefs>;

/** The file a player carries saves in, as any object: its parts go through the doors above, which say by version why a
 *  newer one is refused. */
export const parseSaveFile = (text: string): Result<Readonly<Record<string, unknown>>> => parseJsonAt("save file", looseObject({}), text);
