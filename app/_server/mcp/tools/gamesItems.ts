import { z } from "zod";

import { conceptSchema, exprSchema, gameSchema, screenSchema } from "@gt/domain/game.schema";
import { COND_OPS, EXPR_MAX } from "@gt/domain/gameExpr";
import { gameMechanicsSchema } from "@gt/domain/gameMechanics.schema";

import { LINE_FIELDS, LOCATION_FIELDS, ROLE_FIELDS, SCREEN_FIELDS, type Whose } from "./gamesFields.ts";

// THE SHAPES `gt_games` TAKES, PUBLISHED (spark sphinx-gravitone-crossfire WP6). The write ops read their items as
// `unknown` and hand them to the game door (@gt/domain/game.schema), which refuses in its own words and lets
// ./gamesShape.ts refuse the studio's fields by name first. Their items were `{}` in tools/list, so an agent without the
// repo could not write a game. Here each item's JSON Schema is DERIVED from that same door (zod's toJSONSchema, input
// side) and attached to the `unknown` as metadata: tools/list shows the shape, the parse stays the door's.
//
// Kept small, since every agent reads tools/list: a condition (recursive in the door) is one described node, not a
// `$ref` graph (a `$ref` inside a family tool's `oneOf` would point at the wrong root); the studio's fields (a drawn
// picture, takes, a cast voice, plates, portraits) are left out, since an agent may not send them; and `maxLength`,
// `pattern` and other limits stay, since they are what an agent's write is refused for.

const EXPR = {
  type: "object",
  description: `Cond: {flag, op: ${COND_OPS.join("|")}, value} | {all: [Cond]} | {any: [Cond]} | {not: Cond}; depth <= ${EXPR_MAX.depth}, <= ${EXPR_MAX.leaves} comparisons`,
};

/** The fields of an item the studio holds (./gamesFields.ts `studio`): never sent by the agent, so not published. */
const studio = (fields: Readonly<Record<string, Whose>>): readonly string[] => Object.keys(fields).filter((k) => fields[k] === "studio");
const STUDIO = { screen: studio(SCREEN_FIELDS), line: studio(LINE_FIELDS), role: studio(ROLE_FIELDS), location: studio(LOCATION_FIELDS) } as const;

/** The door's condition, met by reference wherever a screen, line, route or fact holds one. */
const EXPR_NODE: z.core.$ZodType = exprSchema;

type Json = { [k: string]: unknown };
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Drops the named properties (and their `required` entry) from an object schema. */
function without(js: Json, keys: readonly string[]): Json {
  if (!isObj(js["properties"])) return js;
  const properties = Object.fromEntries(Object.entries(js["properties"]).filter(([k]) => !keys.includes(k)));
  const required = Array.isArray(js["required"]) ? (js["required"] as unknown[]).filter((k) => typeof k !== "string" || !keys.includes(k)) : undefined;
  return { ...js, properties, ...(required === undefined || required.length === 0 ? {} : { required }) };
}

function jsonOf(schema: z.core.$ZodType): Json {
  const out = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
    override: (ctx) => {
      if (ctx.zodSchema !== EXPR_NODE) return;
      const js = ctx.jsonSchema as Json;
      for (const k of Object.keys(js)) Reflect.deleteProperty(js, k);
      Object.assign(js, EXPR);
    },
  }) as Json;
  const { $schema: _s, $defs: _d, ...rest } = out;
  return rest;
}

const elementOf = (s: z.core.$ZodType): z.core.$ZodType => {
  const inner = s instanceof z.ZodOptional ? s.unwrap() : s;
  return inner instanceof z.ZodArray ? inner.element : inner;
};

const screenJson = (): Json => {
  const js = without(jsonOf(screenSchema), STUDIO.screen);
  const props = js["properties"] as Json;
  const lines = props["lines"];
  if (isObj(lines) && isObj(lines["items"])) props["lines"] = { ...lines, items: without(lines["items"], STUDIO.line) };
  return js;
};

/** Each item shape, built once. */
export const GAME_ITEMS = {
  screen: screenJson(),
  concept: without(jsonOf(conceptSchema), ["picked"]),
  flag: jsonOf(elementOf(gameSchema.shape.flags)),
  role: without(jsonOf(elementOf(gameSchema.shape.roles)), STUDIO.role),
  location: without(jsonOf(elementOf(gameSchema.shape.locations)), STUDIO.location),
  test: jsonOf(elementOf(gameSchema.shape.tests)),
  mechanics: jsonOf(gameMechanicsSchema),
  world: jsonOf(elementOf(gameSchema.shape.world)),
} as const;

export type GameItem = keyof typeof GAME_ITEMS;

/** An item the door reads, published with its shape. */
export const itemArg = (item: GameItem): z.ZodUnknown => z.unknown().meta(GAME_ITEMS[item]);

/** A whole object the door reads (mechanics, world), published with its shape. */
export const objectArg = (item: GameItem) => z.record(z.string(), z.unknown()).meta(GAME_ITEMS[item]);
