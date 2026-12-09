import { z } from "zod";

import { parseAt } from "./door.ts";
import type { Result } from "./errors.ts";
import { choiceSchema, routeSchema, screenSchema } from "./game.schema.ts";
import { shotSchema } from "./gameBank.schema.ts";
import { LIVE_SCREEN_RE, RUN_ID_RE, WORLD_MAX, type LiveRun, type LiveScreen } from "./gameWorld.ts";

// THE LIVE WORLD'S DOOR (spark dating-sim WP-0). A live scene is a screen through the game's own screen door with three
// differences: its id is `l-<n>`, its ways may reach an `l-` or an `s-` screen, and it carries a shot card. It has no
// checks, no timer, no picture variants (its picture is the bank's) and no landmark or ask (those are authored).
// Heart moves are not on it: they ride the step (./gamePlay.ts `Step.via.moves`).

const anyScreen = z.string().regex(/^(s-[0-9]{1,5}|l-[0-9]{1,4})$/);
const liveChoice = choiceSchema.omit({ check: true }).extend({ to: anyScreen });
const liveRoute = routeSchema.extend({ to: anyScreen });

export const liveScreenSchema = screenSchema
  .omit({ id: true, choices: true, next: true, timer: true, image: true, landmark: true, ask: true })
  .extend({
    id: z.string().regex(LIVE_SCREEN_RE),
    choices: z.array(liveChoice).max(6),
    next: z.array(liveRoute).min(1).max(6).optional(),
    shot: shotSchema.optional(),
  });

export const liveRunSchema = z.strictObject({
  id: z.string().regex(RUN_ID_RE),
  slug: z.string().min(1).max(80),
  rev: z.string().min(10).max(40),
  at: z.string().min(10).max(40),
  screens: z
    .array(liveScreenSchema)
    .max(WORLD_MAX.runScreens)
    .refine((ss) => new Set(ss.map((s) => s.id)).size === ss.length, { message: "two live screens share one id" }),
  pictures: z.record(z.string().regex(LIVE_SCREEN_RE), z.string().regex(/^b-[0-9]{1,6}$/)),
  paints: z.number().int().min(0).max(WORLD_MAX.paintsPerRun),
  kept: z.string().min(10).max(40).optional(),
  trial: z.string().regex(/^[a-z][a-z-]{0,23}$/).optional(),
});

export const parseLiveRun = (input: unknown): Result<LiveRun> => parseAt("live run", liveRunSchema, input) as Result<LiveRun>;
export const parseLiveScreen = (input: unknown): Result<LiveScreen> => parseAt("live screen", liveScreenSchema, input) as Result<LiveScreen>;
