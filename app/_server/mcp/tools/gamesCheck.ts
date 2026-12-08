import { setImmediate as breathe } from "node:timers/promises";

import { z } from "zod";

import { ok } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { exploring, playTest, type Exploration, type WalkResult } from "@gt/domain/gameExplore";
import { validateGame, type Finding } from "@gt/domain/gameValidate";

import { readGame } from "../../../../lib/games/store.ts";
import { defineOp, READS, type McpToolSpec, type Obj } from "../op.ts";
import { gameView, GAMES_OPS_FAMILY, guard, slugArg } from "./gamesShape.ts";

// `gt_games check` (spark game-engine WP-A): the state search (@gt/domain/gameExplore) and the saved walks, on request.
// It is not run on a save: The Lantern Quarter is half a million positions and two seconds of work. It reads the game
// once and writes nothing, and gives the event loop back every SLICE_MS, so a page or a stream is served in between.
//
// An unfinished search leaves `unreached` and `neverOffered` OUT of the answer: an empty list would read as "none".
// `may-strand` is the one finding the search can settle, so a finished one clears it on every screen where no player
// was ever left without a way on; `cleared` names them.

/** The states a search may hold: twice The Lantern Quarter's. Measured on it with a counter loop added (2026-12-08): 0.6 GB
 *  of memory at this, 1.2 GB at the most a caller may ask. */
export const CHECK_STATES = 1_000_000;
const CHECK_STATES_MAX = 2_000_000;
const SLICE_MS = 10;
const WITNESSES_MAX = 50;
const IDS_MAX = 200;

async function explored(g: Game, maxStates: number): Promise<Exploration> {
  const it = exploring(g, { maxStates });
  let since = performance.now();
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
    if (performance.now() - since < SLICE_MS) continue;
    await breathe();
    since = performance.now();
  }
}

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

/** The findings a search leaves standing, and the screens whose `may-strand` it cleared. */
function settled(found: readonly Finding[], x: Exploration): { readonly findings: readonly Finding[]; readonly cleared: readonly string[] } {
  const stuck = new Set(x.stuck.map((s) => s.screenId));
  const clears = (f: Finding): boolean => x.complete && f.kind === "may-strand" && f.screenId !== undefined && !stuck.has(f.screenId);
  return { findings: found.filter((f) => !clears(f)), cleared: found.flatMap((f) => (clears(f) && f.screenId !== undefined ? [f.screenId] : [])) };
}

export const GAMES_CHECK_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "check",
    title: "Check a game",
    description: "Search every state a player can reach and play the saved walks: stuck screens and endings with the picks that lead there, screens never reached, choices never open. complete:false = the rest is unknown.",
    input: z.object({ slug: slugArg, maxStates: z.number().int().min(1).max(CHECK_STATES_MAX).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async ({ slug, maxStates }) => {
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const g = r.value;
      const x = await explored(g, maxStates ?? CHECK_STATES);
      const { findings, cleared } = settled(validateGame(g), x);
      return ok({
        slug,
        search: {
          complete: x.complete,
          states: x.states,
          ...some("stuck", x.stuck, WITNESSES_MAX),
          ...some("endings", x.endings, WITNESSES_MAX),
          ...(x.complete ? { ...some("unreached", x.unreached, IDS_MAX), ...some("neverOffered", x.neverOffered, IDS_MAX) } : {}),
        },
        tests: await played(g),
        findings,
        cleared,
        updatedAt: g.updatedAt,
        view: gameView(slug),
      });
    },
  }),
];
