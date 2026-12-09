import { setImmediate as breathe } from "node:timers/promises";

import { z } from "zod";

import { ok } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { playTest, type WalkResult } from "@gt/domain/gameExplore";
import { readingKey, type Readings } from "@gt/domain/gameReadings";
import { validateGame } from "@gt/domain/gameValidate";

import { CHECK_STATES, CHECK_STATES_MAX, searchGame, settled } from "../../../../lib/games/check.ts";
import { leverCounts } from "../../../../lib/games/mechanics.ts";
import { settledOf } from "../../../../lib/games/settled.ts";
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
//
// `readings` (tiger C3, @gt/domain/gameReadings): re-done choices and echoes, each with the picks to where it shows, and the
// choices that decide which endings stay reachable (left out while the search is unfinished: unknown). Re-done and echo are
// also warnings among `findings`, but for the ones the owner settled as written (`settled`, lib/games/settled.ts). Only the
// owner settles: a reading is fixed in the story or kept by the owner, never waved through by the agent.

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

/** The readings as the agent reads them: each with its walk's picks, and whether the owner settled it. */
function readingsOf(r: Readings, marks: readonly string[]): Obj {
  const kept = (k: string): Obj => (marks.includes(k) ? { settled: true } : {});
  const walk = (w: { readonly picks: readonly string[]; readonly fails?: readonly number[] }): Obj => ({ picks: w.picks, ...(w.fails === undefined ? {} : { fails: w.fails }) });
  return {
    ...some("redone", r.redone.map((x) => ({ screenId: x.screenId, choiceId: x.choiceId, positions: x.positions, open: x.open, ...walk(x.witness), ...kept(readingKey(x)) })), WITNESSES_MAX),
    ...some("echoes", r.echoes.map((x) => ({ screenId: x.screenId, choiceId: x.choiceId, sibling: x.sibling, positions: x.positions, ...walk(x.witness), ...kept(readingKey(x)) })), WITNESSES_MAX),
    ...(r.decides === undefined ? {} : { ...some("decides", r.decides, IDS_MAX), weighed: r.weighed }),
  };
}

export const GAMES_CHECK_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "check",
    title: "Check a game",
    description: "Search every state a player can reach and play the saved walks: stuck screens with their picks, endings (endingPicks: true adds theirs), screens never reached, choices never open, lever counts, readings (re-done choices, echoes, choices that decide endings). complete:false = the rest is unknown.",
    input: z.object({ slug: slugArg, maxStates: z.number().int().min(1).max(CHECK_STATES_MAX).optional(), endingPicks: z.boolean().optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async ({ slug, maxStates, endingPicks }) => {
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const g = r.value;
      const marks = await guard(() => settledOf(g));
      if (!marks.ok) return marks;
      const x = await searchGame(g, maxStates ?? CHECK_STATES);
      const { findings, cleared } = settled(g, validateGame(g), x, marks.value);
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
        readings: readingsOf(x.readings, marks.value),
        findings,
        cleared,
        updatedAt: g.updatedAt,
        view: gameView(slug),
      });
    },
  }),
];
