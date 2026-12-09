import { err, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { Walk } from "@gt/domain/gamePlay";
import type { LiveRun, LiveScreen } from "@gt/domain/gameWorld";

import type { ReasonFn } from "./live.ts";

// THE LIVE WORLD'S WRITER (spark dating-sim WP-B). The next live scene after a walk: the director's word first
// (@gt/domain/gameWorld mustLand -> the landmark), else one `game-world` turn on the seat (pipeline/GAME-WORLD-PROMPT.md)
// whose answer passes the live-screen door (parseLiveScreen), gets ONE repair, and otherwise falls to the next landmark.
// Her card and heart (values, dislikes, revealed secrets only) and the world ride every prompt (registry
// llm-dialogue-quality-control/voice-bible-in-every-prompt). Never writes a flag; heart moves ride live answers.

export const GAME_WORLD_TURN = "game-world" as const;
export const WORLD_TIMEOUT_MS = 20_000;

export type WorldDeps = { readonly reason?: ReasonFn; readonly template?: string; readonly timeoutMs?: number };
export type NextScene = { readonly run: LiveRun; readonly next: LiveScreen | { readonly landmark: string } };

export async function nextScene(game: Game, run: LiveRun | undefined, walk: Walk, d: WorldDeps = {}): Promise<Result<NextScene>> {
  void game;
  void run;
  void walk;
  void d;
  return err("unavailable", "the live world's writer is not built yet (spark dating-sim WP-B)");
}
