import { err, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { LiveRun } from "@gt/domain/gameWorld";

// A GAME'S LIVE RUNS (spark dating-sim WP-B): `<GAMES_STORE_DIR>/<slug>/runs/<id>.json`, each through the run door
// (@gt/domain/gameWorld.schema parseLiveRun), written atomically. Keeping a run (an owner act, WP-E calls it) turns its `l-`
// screens into fresh `s-` screens of the game (never a reused or retired id) joined where the run left the written graph.

export function readRun(slug: string, runId: string): Result<LiveRun> {
  void slug;
  void runId;
  return err("unavailable", "live runs are not built yet (spark dating-sim WP-B)");
}

export function writeRun(run: LiveRun): Result<LiveRun> {
  void run;
  return err("unavailable", "live runs are not built yet (spark dating-sim WP-B)");
}

export function listRuns(slug: string): Result<readonly LiveRun[]> {
  void slug;
  return err("unavailable", "live runs are not built yet (spark dating-sim WP-B)");
}

/** The game with the run's screens written in as `s-` screens; the caller writes it through the store. */
export function keptGame(game: Game, run: LiveRun): Result<Game> {
  void game;
  void run;
  return err("unavailable", "keeping a run is not built yet (spark dating-sim WP-B)");
}
