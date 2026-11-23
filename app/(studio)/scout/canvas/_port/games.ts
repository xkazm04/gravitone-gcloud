import "server-only";

// THE GAMES BASIN'S READ (spark games S2 WP7): every game a side holds, as the facts its river prints, read through the
// /games port (../../../games/_port) - the fixture universe's games on the fixture side, the games root folder by folder
// on the real side. A game.json that does not read answers with its own sentence; the page then draws no basin.

import { err, errorMessage, ok, type Result } from "@gt/domain/errors";

import { readGameFacts } from "../../../games/_list/facts.ts";
import type { GamesPort } from "../../../games/_port/types.ts";
import type { CanvasGame } from "./contract.ts";

export async function canvasGames(port: GamesPort): Promise<Result<{ readonly games: readonly CanvasGame[] }>> {
  try {
    return ok({ games: await readGameFacts(port) });
  } catch (e) {
    return err("unavailable", `games: ${errorMessage(e)}`);
  }
}
