"use server";

// THE LIVE WORLD'S TURNS (spark dating-sim WP-0 stub, WP-B fills): the next live scene of a run, and the run as it stands,
// for the owner's studio play (never an agent: as ./live.ts). Never spends: the writer is the seat alone.
import { z } from "zod";

import { err, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game";
import type { NextScene } from "../../../../../lib/games/world.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";

const nextInput = z
  .object({
    slug: z.string().regex(GAME_SLUG_RE),
    runId: z.string().regex(/^r-[0-9a-z]{6,24}$/).optional(),
    walk: z.array(z.unknown()).min(1).max(20_000),
  })
  .strict();
export type NextInput = z.input<typeof nextInput>;

const next = action("games world next", nextInput, async (): Promise<Result<NextScene | null>> => err("unavailable", "not built yet (spark dating-sim WP-B)"));

export async function nextSceneAction(input: NextInput): Promise<ActionResult<NextScene | null>> {
  return next(input);
}
