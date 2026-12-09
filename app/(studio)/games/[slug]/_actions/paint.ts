"use server";

// A LIVE SCENE'S PICTURE (spark dating-sim WP-0 stub, WP-C fills): a bank hit, a draw pending, or nothing. Owner's play only.
import { z } from "zod";

import type { Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game";
import { paintFor, type PaintAnswer } from "../../../../../lib/games/paint.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";

const paintInput = z
  .object({ slug: z.string().regex(GAME_SLUG_RE), runId: z.string().regex(/^r-[0-9a-z]{6,24}$/), screenId: z.string().regex(/^l-[0-9]{1,4}$/) })
  .strict();
export type PaintInput = z.input<typeof paintInput>;

const paint = action("games paint", paintInput, async (i): Promise<Result<PaintAnswer>> => paintFor(i.slug, i.runId, i.screenId));

export async function paintAction(input: PaintInput): Promise<ActionResult<PaintAnswer>> {
  return paint(input);
}
