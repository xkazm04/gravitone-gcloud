"use server";

// THE LIVE WORLD'S TURNS (spark dating-sim WP-B): the next live scene of a run, for the owner's studio play (never an
// agent: as ./live.ts). The game and the run are read from the store, never taken from the client; the client sends its
// walk, read through the step's shape here and walked on the game with the run beside it. One writer turn per 2 s per game
// (lib/games/liveRate.ts, its own key beside the live turn's), because each is the operator's Claude seat. Never spends:
// the `game-world` turn plans the seat alone (lib/text/router.ts).
import { z } from "zod";

import { err, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game";
import type { Walk } from "@gt/domain/gamePlay";
import { RUN_ID_RE } from "@gt/domain/gameWorld";
import { readGameNow } from "../../../../../lib/games/jobs.ts";
import { liveSlot } from "../../../../../lib/games/liveRate.ts";
import { readRun } from "../../../../../lib/games/runs.ts";
import { nextScene, type NextScene } from "../../../../../lib/games/world.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { actorFor } from "./inputs.ts";

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const step = z
  .object({
    screen: z.string().regex(/^(s-[0-9]{1,5}|l-[0-9]{1,4})$/),
    flags: z.record(id, z.union([z.boolean(), z.number().finite(), z.string().max(64)])),
    via: z
      .union([
        z
          .object({
            choice: id,
            label: z.string().min(1).max(200),
            roll: z.object({ value: z.number().int().optional(), ok: z.boolean() }).strict().optional(),
            moves: z.array(z.object({ flag: id, op: z.literal("add"), value: z.number().int() }).strict()).max(8).optional(),
          })
          .strict(),
        z.object({ route: id }).strict(),
      ])
      .optional(),
  })
  .strict();

const nextInput = z
  .object({
    slug: z.string().regex(GAME_SLUG_RE),
    runId: z.string().regex(RUN_ID_RE).optional(),
    walk: z.array(step).min(1).max(20_000),
  })
  .strict();
export type NextInput = z.input<typeof nextInput>;

const next = action("games world next", nextInput, async (i, who): Promise<Result<NextScene | null>> => {
  if (actorFor(who).kind === "agent") return err("refused", "a live world is played by the owner in the studio, never by an agent");
  const game = readGameNow(i.slug);
  if (!game.ok) return game;
  const run = i.runId === undefined ? undefined : readRun(i.slug, i.runId);
  if (run !== undefined && !run.ok) return run;
  if (!liveSlot(`world:${i.slug}`)) return err("refused", "one live scene per 2 seconds per game", { detail: "rate" });
  return nextScene(game.value, run?.value, i.walk as Walk);
});

export async function nextSceneAction(input: NextInput): Promise<ActionResult<NextScene | null>> {
  return next(input);
}
