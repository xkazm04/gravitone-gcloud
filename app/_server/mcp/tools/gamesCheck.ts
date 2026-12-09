import { setImmediate as breathe } from "node:timers/promises";

import { z } from "zod";

import { ok } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { playTest, type WalkResult } from "@gt/domain/gameExplore";
import { validateGame } from "@gt/domain/gameValidate";

import { CHECK_STATES, CHECK_STATES_MAX, searchGame, settled } from "../../../../lib/games/check.ts";
import { leverCounts } from "../../../../lib/games/mechanics.ts";
import { readGame } from "../../../../lib/games/store.ts";
import { defineOp, READS, type McpToolSpec, type Obj } from "../op.ts";
import { gameView, GAMES_OPS_FAMILY, guard, slugArg } from "./gamesShape.ts";

// `gt_games check` (spark game-engine WP-A): the state search (@gt/domain/gameExplore) and the saved walks, on request.
// It is not run on a save, reads the game once and writes nothing. The search is lib/games/check.ts, shared with the room:
// one at a time per server, and it never holds the event loop.
//
// An unfinished search leaves `unreached` and `neverOffered` OUT of the answer: an empty list would read as "none".
// `may-strand` is the one finding the search can settle, so a finished one clears it on every screen where no player
// was ever left without a way on; `cleared` names them. `counts` are the engine's levers the game pulls (ten-ideas 2:
// locked choices with a note, timed screens, one-time choices, checks, live screens, conditional lines), as the room's
// Checks department counts them (lib/games/mechanics.ts).

const WITNESSES_MAX = 50;
const IDS_MAX = 200;

async function played(g: Game): Promise<readonly WalkResult[]> {
  const out: WalkResult[] = [];
  for (const t of g.tests ?? []) {
    out.push(playTest(g, t));
    await breathe();
  }
  return out;
}

/** A list cut to `max`, with how many there are when it was. */
const some = (key: string, xs: readonly unknown[], max: number): Obj => ({ [key]: xs.slice(0, max), ...(xs.length > max ? { [`${key}Count`]: xs.length } : {}) });

export const GAMES_CHECK_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "check",
    title: "Check a game",
    description: "Search every state a player can reach and play the saved walks: stuck screens with their picks, endings (endingPicks: true adds theirs), screens never reached, choices never open, lever counts. complete:false = the rest is unknown.",
    input: z.object({ slug: slugArg, maxStates: z.number().int().min(1).max(CHECK_STATES_MAX).optional(), endingPicks: z.boolean().optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async ({ slug, maxStates, endingPicks }) => {
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const g = r.value;
      const x = await searchGame(g, maxStates ?? CHECK_STATES);
      const { findings, cleared } = settled(validateGame(g), x);
      return ok({
        slug,
        search: {
          complete: x.complete,
          states: x.states,
          ...some("stuck", x.stuck, WITNESSES_MAX),
          // A long game's way to an ending is dozens of ids: wanted for a saved walk, and in the way otherwise.
          ...some("endings", endingPicks === true ? x.endings : x.endings.map((e) => e.screenId), WITNESSES_MAX),
          ...(x.complete ? { ...some("unreached", x.unreached, IDS_MAX), ...some("neverOffered", x.neverOffered, IDS_MAX) } : {}),
        },
        tests: await played(g),
        counts: leverCounts(g),
        findings,
        cleared,
        updatedAt: g.updatedAt,
        view: gameView(slug),
      });
    },
  }),
];
