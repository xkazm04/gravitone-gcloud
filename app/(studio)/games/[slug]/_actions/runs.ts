"use server";

// A GAME'S LIVE RUNS IN THE ROOM (spark dating-sim WP-0 stub, WP-E fills over lib/games/runs.ts): the list, and keeping one
// as written screens (an owner act).
import { z } from "zod";

import { err, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game";
import type { LiveRun } from "@gt/domain/gameWorld";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";

const listInput = z.object({ slug: z.string().regex(GAME_SLUG_RE) }).strict();
const keepInput = z.object({ slug: z.string().regex(GAME_SLUG_RE), runId: z.string().regex(/^r-[0-9a-z]{6,24}$/) }).strict();

const list = action("games runs", listInput, async (): Promise<Result<readonly LiveRun[]>> => err("unavailable", "not built yet (spark dating-sim WP-E)"));
const keep = action("games keep run", keepInput, async (): Promise<Result<{ readonly screens: number }>> => err("unavailable", "not built yet (spark dating-sim WP-E)"));

export async function runsAction(input: z.input<typeof listInput>): Promise<ActionResult<readonly LiveRun[]>> {
  return list(input);
}
export async function keepRunAction(input: z.input<typeof keepInput>): Promise<ActionResult<{ readonly screens: number }>> {
  return keep(input);
}
