// WHERE "PLAY FROM HERE" BEGINS, pure: on the flags of the shortest play-through from the start to the screen
// (@gt/domain/gameReach), with that road behind it, so back walks the way a player would have come. A screen no
// play-through reaches begins on the flags the game declares, with nothing behind it, and says so (`reached`).
import type { Game } from "@gt/domain/game";
import { initialFlags, stepTo } from "@gt/domain/gamePlay";
import { reachTo } from "@gt/domain/gameReach";
import { arrive, type Play } from "@gt/domain/gameRun";

export type Origin = { readonly play: Play; readonly reached: boolean };

export function originOf(game: Game, from: string): Origin | undefined {
  const screen = game.screens.find((s) => s.id === from);
  if (screen === undefined) return undefined;
  const road = reachTo(game, from);
  return road === null ? { play: arrive([stepTo(screen, initialFlags(game))]), reached: false } : { play: arrive(road.path), reached: true };
}
