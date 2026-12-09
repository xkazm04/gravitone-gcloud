import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { GameMechanics } from "@gt/domain/gameMechanics";

import { patched, withMechanics, type MechanicsPatch } from "./mechanics.ts";
import { mutateGame, type MutateOptions, type Saved } from "./store.ts";

// THE OWNER SETS A GAME'S RULES (spark game-mechanics WP-5): which mechanics are switched on and how each is tuned, one
// `mutateGame`. Whole (`mechanics`: what is on, and nothing else) or a patch (per mechanic: params, or null for off). The
// door reads the result (@gt/domain/gameMechanics.schema), so a band list out of order is refused in its words.
//
// No owned mark: the agent may propose mechanics through `gt_games write`, and the owner's act here is simply the later
// write. Nothing here spends.

export type MechanicsChange = { readonly mechanics: GameMechanics } | { readonly patch: MechanicsPatch };

export function mechanicsAfter(g: Pick<Game, "mechanics">, change: MechanicsChange): GameMechanics | undefined {
  return "mechanics" in change ? patched(undefined, change.mechanics as MechanicsPatch) : patched(g.mechanics, change.patch);
}

export function setMechanics(slug: string, change: MechanicsChange, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g): Result<Game> => {
      if ("patch" in change && Object.keys(change.patch).length === 0) return err("invalid", `${slug}: a rules patch names at least one mechanic`);
      return ok(withMechanics(g, mechanicsAfter(g, change)));
    },
    o,
  );
}
