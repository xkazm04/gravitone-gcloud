"use server";

// WHERE RANDOM PLAYERS GO, FOR THE ROOM (tiger S3): the reach of the game as it is written now (lib/games/reach.ts, on the
// search's one-at-a-time queue, kept per updatedAt), and a listening stop's uncovered lines as one receipt. The stop resolves
// to screen ids before the ask, so the receipt, its price and the owner's confirm (./asks.ts confirmAskAction) are the ones
// any uncovered ask has. Reading spends nothing; the ask launches nothing.
import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game.schema";
import { REACH_STOPS } from "@gt/domain/gameReachShare";

import { readGameNow, type GameAsk } from "../../../../../lib/games/jobs.ts";
import { askLinesAtStop, readReach, type ReachRead } from "../../../../../lib/games/reach.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { serverGames, SIDE } from "../../_port/port.ts";
import { actorFor } from "./inputs.ts";

const slug = z.string().regex(GAME_SLUG_RE);
const reachInput = z.strictObject({ slug });
const stopInput = z.strictObject({ slug, of: z.literal(REACH_STOPS) });
export type ReachInput = z.input<typeof reachInput>;
export type ReachStopInput = z.input<typeof stopInput>;

const read = action("games reach", reachInput, async (i): Promise<Result<ReachRead>> => {
  // The fixture universe's game is played as it is; the real one as its file reads now.
  const g = SIDE === "fixture" ? await serverGames().room(i.slug).then((v) => (v === undefined ? err("not-found", `${i.slug} is not a game`) : ok(v.game))) : readGameNow(i.slug);
  if (!g.ok) return g;
  return readReach(g.value);
});

const ask = action("games ask reach lines", stopInput, (i, who): Promise<Result<GameAsk>> => askLinesAtStop(i.slug, i.of, { actor: actorFor(who) }));

export async function reachAction(input: ReachInput): Promise<ActionResult<ReachRead>> {
  return read(input);
}
export async function askReachLinesAction(input: ReachStopInput): Promise<ActionResult<GameAsk>> {
  return ask(input);
}
