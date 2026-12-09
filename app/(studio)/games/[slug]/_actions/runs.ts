"use server";

// A GAME'S LIVE RUNS IN THE ROOM (spark dating-sim WP-E over lib/games/runs.ts): the list, newest first; keeping one as
// written screens (the owner's act: its `l-` screens become fresh `s-` screens of the game, one mutateGame under the game's
// lock, then the run is marked kept); and the trial reports a persona's headless run left (lib/games/reports.ts). Keeping is
// refused to an agent, on the fixture side, on a read-only game (in the store's words) and on a run already kept. Nothing
// here spends.
import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game";
import { RUN_ID_RE, type LiveRun } from "@gt/domain/gameWorld";

import { listTrials, type TrialReport } from "../../../../../lib/games/reports.ts";
import { keptGame, listRuns, readRun, writeRun } from "../../../../../lib/games/runs.ts";
import { mutateGame } from "../../../../../lib/games/store.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { SIDE } from "../../_port/port.ts";
import { actorFor } from "./inputs.ts";

const listInput = z.object({ slug: z.string().regex(GAME_SLUG_RE) }).strict();
const keepInput = z.object({ slug: z.string().regex(GAME_SLUG_RE), runId: z.string().regex(RUN_ID_RE) }).strict();

const newestFirst = (runs: readonly LiveRun[]): readonly LiveRun[] => [...runs].sort((a, b) => b.at.localeCompare(a.at));

const list = action("games runs", listInput, async (i): Promise<Result<readonly LiveRun[]>> => {
  if (SIDE === "fixture") return ok([]);
  const r = listRuns(i.slug);
  // A trial's runs stay out of the owner's list: the trial's report is what the desk shows for it.
  return r.ok ? ok(newestFirst(r.value.filter((x) => x.trial === undefined))) : r;
});

const keep = action("games keep run", keepInput, async (i, who): Promise<Result<{ readonly screens: number }>> => {
  if (actorFor(who).kind === "agent") return err("refused", "keeping a run is the owner's act; an agent reads runs through gt_games runs");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  const run = readRun(i.slug, i.runId);
  if (!run.ok) return run;
  if (run.value.kept !== undefined) return err("conflict", `${i.runId} was kept on ${run.value.kept}`);
  const w = await mutateGame(i.slug, (g) => keptGame(g, run.value));
  if (!w.ok) return w;
  const marked = writeRun({ ...run.value, kept: new Date().toISOString() });
  if (!marked.ok) return marked;
  return ok({ screens: run.value.screens.length });
});

const trials = action("games trials", listInput, async (i): Promise<Result<readonly TrialReport[]>> => {
  if (SIDE === "fixture") return ok([]);
  const r = await listTrials(i.slug);
  return r.ok ? ok(r.value.trials) : r;
});

export async function runsAction(input: z.input<typeof listInput>): Promise<ActionResult<readonly LiveRun[]>> {
  return list(input);
}
export async function keepRunAction(input: z.input<typeof keepInput>): Promise<ActionResult<{ readonly screens: number }>> {
  return keep(input);
}
export async function trialsAction(input: z.input<typeof listInput>): Promise<ActionResult<readonly TrialReport[]>> {
  return trials(input);
}
