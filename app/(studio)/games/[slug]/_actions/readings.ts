"use server";

// THE OWNER SETTLES A READING AS WRITTEN (tiger C3): a re-done choice or an echo the search named (@gt/domain/gameReadings),
// looked at and kept, so it stops standing among the warnings. One Server Action through the one action core, one
// lib/games/settled.ts write beside the game, never in it. The owner's alone: an act-scope token is refused, since a
// warning the agent could wave away is one nobody judged. A read-only game refuses in the store's words.
import { z } from "zod";

import { err, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game";

import { settleReading } from "../../../../../lib/games/settled.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { SIDE } from "../../_port/port.ts";
import { actorFor } from "./inputs.ts";

const settleInput = z.object({ slug: z.string().regex(GAME_SLUG_RE), key: z.string().min(1).max(260), on: z.boolean() }).strict();

export type SettleInput = z.input<typeof settleInput>;

const settle = action("games settle reading", settleInput, async (i, who): Promise<Result<readonly string[]>> => {
  if (actorFor(who).kind === "agent") return err("refused", "a reading is settled as written by the owner; an agent fixes the story instead");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  return settleReading(i.slug, i.key, i.on);
});

export async function settleReadingAction(input: SettleInput): Promise<ActionResult<readonly string[]>> {
  return settle(input);
}
