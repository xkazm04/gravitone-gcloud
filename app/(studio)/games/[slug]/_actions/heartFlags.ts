// THE HIDDEN-VALUE FLAGS A HEART GAME NEEDS, PURE (spark dating-sim WP-E). Apart from ./heartInputs.ts because the Rules
// desk (a client module) reads these, and that file loads zod for the doors.
import type { Flag, Game } from "@gt/domain/game";
import { heartFlagName } from "@gt/domain/gameHeart";

/** The hidden-value flags a game with `heart` on lacks: one per role with a heart and value, int 0..max, never shown. */
export function missingHeartFlags(g: Pick<Game, "flags" | "roles" | "mechanics">): readonly Flag[] {
  const values = g.mechanics?.heart?.values ?? [];
  const held = new Set(g.flags.map((f) => f.name));
  return g.roles.flatMap((r) =>
    r.heart === undefined
      ? []
      : values.flatMap((v): Flag[] => {
          const name = heartFlagName(r.id, v.id);
          return held.has(name) ? [] : [{ name, type: "int", initial: 0, min: 0, max: v.max, about: r.id, heart: v.id }];
        }),
  );
}

/** The held heart flags whose bounds no longer match their value's (a value's max moved on the Rules desk): each with its
 *  bounds as they should be, the initial held inside them. */
export function reboundHeartFlags(g: Pick<Game, "flags" | "mechanics">): readonly Flag[] {
  const values = new Map((g.mechanics?.heart?.values ?? []).map((v) => [v.id, v]));
  return g.flags.flatMap((f): Flag[] => {
    const v = f.heart === undefined || f.type !== "int" ? undefined : values.get(f.heart);
    if (v === undefined || (f.min === 0 && f.max === v.max)) return [];
    const initial = typeof f.initial === "number" ? Math.min(v.max, Math.max(0, f.initial)) : 0;
    return [{ ...f, initial, min: 0, max: v.max }];
  });
}

/** The game with every missing heart flag added and every held one re-bounded to its value. */
export function withHeartFlags(g: Game): Game {
  const fixed = new Map(reboundHeartFlags(g).map((f) => [f.name, f]));
  return { ...g, flags: [...g.flags.map((f) => fixed.get(f.name) ?? f), ...missingHeartFlags(g)] };
}
