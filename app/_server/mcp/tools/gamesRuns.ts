import { z } from "zod";

import { ok } from "@gt/domain/errors";

import { listTrials, TRIALS_MAX } from "../../../../lib/games/reports.ts";
import { listRuns } from "../../../../lib/games/runs.ts";
import { runSummary } from "../../../../lib/games/runSummary.ts";
import { readGame } from "../../../../lib/games/store.ts";
import { defineOp, READS, type McpToolSpec } from "../op.ts";
import { gameView, GAMES_OPS_FAMILY, guard, slugArg } from "./gamesShape.ts";

// A DATING GAME'S RUNS AND TRIALS ON THE AGENT DOOR (spark dating-sim WP-E). One read, no write - one op and not two because
// the family's description (its ops listed) is at the 240-character limit (../projection.ts): `runs` answers each live run
// as a row (lib/games/runSummary.ts: its live scenes, the highest beat reached, the ending, the pictures reused and drawn,
// when it was kept), newest first; `runs` with `trials: true` answers the trial reports a persona's headless run left
// (pipeline/game-trial.mts, lib/games/reports.ts) - the beats reached, how she felt scene by scene with the raw hidden
// values, her verdict and reason - newest first, with how many files did not read. Keeping a run is the owner's act in
// the room (app/(studio)/games/[slug]/_actions/runs.ts); there is no op for it. Running a trial spends the operator's
// Claude seat, so it is the CLI's, never an op.

const RUNS_MAX = 100;

export const GAMES_RUNS_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "runs",
    title: "A game's live runs or trial reports",
    description: "A dating game's live runs newest first (limit<=100: scenes, highest beat, ending, pictures reused/drawn, kept); trials:true answers the trial reports instead (persona, beats, feelings and raw values, verdict, reason).",
    input: z.object({ slug: slugArg, trials: z.boolean().optional(), limit: z.number().int().min(1).max(RUNS_MAX).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async ({ slug, trials, limit }) => {
      const g = await guard(() => readGame(slug));
      if (!g.ok) return g;
      if (trials === true) {
        const t = await listTrials(slug, Math.min(limit ?? 10, TRIALS_MAX));
        if (!t.ok) return t;
        return ok({ slug, trials: t.value.trials, ...(t.value.unread === 0 ? {} : { unread: t.value.unread }), view: gameView(slug) });
      }
      const r = listRuns(slug);
      if (!r.ok) return r;
      const rows = [...r.value].sort((a, b) => b.at.localeCompare(a.at)).map((x) => runSummary(g.value, x));
      const max = limit ?? 20;
      return ok({ slug, runs: rows.slice(0, max), ...(rows.length > max ? { truncated: true, total: rows.length } : {}), view: gameView(slug) });
    },
  }),
];
