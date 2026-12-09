// THE HEART DESK'S WRITES, PURE (spark dating-sim WP-E): the doors the owner's heart acts read their input through, and the
// game each act makes - the courted role's heart set or cleared, the world set or cleared, and the hidden-value flags every
// role with a heart is missing (or holds with bounds its value no longer has). A plain module (a "use server" file exports
// only async functions; ./heart.ts calls these under the game's lock). Whether the result is a game is the game door's to say (the store reads every write through it),
// so the shapes here hold only the outer bounds.
import { z } from "zod";

import { GAME_SLUG_RE, type Expr, type Game, type LiveFact } from "@gt/domain/game";
import { HEART_MAX, type RoleHeart } from "@gt/domain/gameHeart";
import { WORLD_MAX, type GameWorld } from "@gt/domain/gameWorld";

const slug = z.string().regex(GAME_SLUG_RE);
const roleId = z.string().min(1).max(80);
const expectUpdatedAt = z.string().max(40).optional();
const item = z.string().trim().min(1).max(HEART_MAX.item);

const secret = z.strictObject({ text: z.string().trim().min(1).max(400), secret: z.literal(true).optional(), revealWhen: z.unknown().optional() });
const heart = z.strictObject({
  wants: z.string().trim().max(HEART_MAX.wants),
  values: z.array(item).max(HEART_MAX.items),
  dislikes: z.array(item).max(HEART_MAX.items),
  secrets: z.array(secret).max(HEART_MAX.secrets),
});
const world = z.strictObject({ tone: z.string().trim().max(WORLD_MAX.tone), limits: z.array(z.string().trim().min(1).max(WORLD_MAX.limit)).max(WORLD_MAX.limits) });

export const roleHeartInput = z.strictObject({ slug, roleId, heart: heart.nullable(), expectUpdatedAt });
export const worldInput = z.strictObject({ slug, world: world.nullable(), expectUpdatedAt });
export const heartFlagsInput = z.strictObject({ slug, expectUpdatedAt });

export type RoleHeartInput = z.input<typeof roleHeartInput>;
export type WorldInput = z.input<typeof worldInput>;
export type HeartFlagsInput = z.input<typeof heartFlagsInput>;

/** A secret as the game holds it: absent keys omitted. */
const factOf = (s: { readonly text: string; readonly secret?: true | undefined; readonly revealWhen?: unknown }): LiveFact => ({
  text: s.text,
  ...(s.secret === true ? { secret: true as const } : {}),
  ...(s.revealWhen === undefined ? {} : { revealWhen: s.revealWhen as Expr }),
});

/** The game with one role's heart set, or cleared by null; `undefined` when the game has no such role. */
export function withRoleHeart(g: Game, id: string, h: z.output<typeof heart> | null): Game | undefined {
  if (!g.roles.some((r) => r.id === id)) return undefined;
  return {
    ...g,
    roles: g.roles.map((r) => {
      if (r.id !== id) return r;
      const { heart: _was, ...rest } = r;
      if (h === null) return rest;
      const next: RoleHeart = { wants: h.wants, values: h.values, dislikes: h.dislikes, secrets: h.secrets.map(factOf) };
      return { ...rest, heart: next };
    }),
  };
}

/** The game with its world set, or cleared by null. */
export function withWorld(g: Game, w: GameWorld | null): Game {
  const { world: _was, ...rest } = g;
  return w === null ? rest : { ...rest, world: { tone: w.tone, limits: w.limits } };
}

export { missingHeartFlags, reboundHeartFlags, withHeartFlags } from "./heartFlags.ts";
