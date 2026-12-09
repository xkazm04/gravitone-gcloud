"use server";

// A LIVE SCENE'S PICTURE (spark dating-sim WP-C): a bank hit, a draw pending, or nothing (the prepared still stays). Studio
// play only: the owner's session, never an agent (an act-scope token is refused here as by the core), because a bank match
// is a turn of the operator's Claude seat and a late draw a turn of the Codex seat. Never spends: both are $0 seats and the
// draw is capped per run by mechanics `world.paintsPerRun` (lib/games/paint.ts).
import { z } from "zod";

import { err, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game";
import { LIVE_SCREEN_RE, RUN_ID_RE } from "@gt/domain/gameWorld";

import { paintFor, type PaintAnswer } from "../../../../../lib/games/paint.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { actorFor } from "./inputs.ts";

const paintInput = z.object({ slug: z.string().regex(GAME_SLUG_RE), runId: z.string().regex(RUN_ID_RE), screenId: z.string().regex(LIVE_SCREEN_RE) }).strict();
export type PaintInput = z.input<typeof paintInput>;

const paint = action("games paint", paintInput, async (i, who): Promise<Result<PaintAnswer>> => {
  if (actorFor(who).kind === "agent") return err("refused", "a live scene's picture is asked by the owner in the studio, never by an agent");
  return paintFor(i.slug, i.runId, i.screenId);
});

export async function paintAction(input: PaintInput): Promise<ActionResult<PaintAnswer>> {
  return paint(input);
}
