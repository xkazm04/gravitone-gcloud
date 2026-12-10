// WHERE "PLAY FROM HERE" BEGINS, pure: on the flags of the shortest play-through from the start to the screen
// (@gt/domain/gameReach), with that road behind it, so back walks the way a player would have come. A screen no
// play-through reaches begins on the flags the game declares, with nothing behind it, and says so (`reached`).
import type { Game } from "@gt/domain/game";
import { initialFlags, stepTo } from "@gt/domain/gamePlay";
import { playPicks } from "@gt/domain/gameExplore";
import { reachTo } from "@gt/domain/gameReach";
import { arrive, type Play } from "@gt/domain/gameRun";

export type Origin = { readonly play: Play; readonly reached: boolean; /** It stands at the end of a walk it was given. */ readonly walked?: true };

/** A walk to play to its end: the picks from the start, and the screen it stops on; "end" follows the routes as far
 *  as they go, and with none it stays where the last pick led. */
export type WalkTo = { readonly picks: readonly string[]; readonly to?: string; /** Indexes into `picks` of checked choices that failed: the search's witness replays them as they fell. */ readonly fails?: readonly number[] };

export function originOf(game: Game, from: string, walk?: WalkTo): Origin | undefined {
  // As far as it goes: a pick closed since leaves the player before it, which is where the walk breaks.
  const played = walk === undefined ? undefined : playPicks(game, walk.picks, walk.to, walk.fails);
  if (played !== undefined) return { play: arrive(played.walk), reached: true, walked: true };
  const screen = game.screens.find((s) => s.id === from);
  if (screen === undefined) return undefined;
  const road = reachTo(game, from);
  return road === null ? { play: arrive([stepTo(screen, initialFlags(game))]), reached: false } : { play: arrive(road.path), reached: true };
}
