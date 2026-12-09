"use server";

// A LIVE SCREEN'S TURN (spark game-mechanics WP-6): the player's words on a live screen in, the role's answer out, through
// the one action core. Studio play only: the owner's session, never an agent (an act-scope token is refused here as by
// the core), and one turn per 2 s per game (lib/games/liveRate.ts) because each turn is the operator's Claude seat. The
// game is read from the store, never taken from the client; the client sends where its player stands - the flags now and
// the choices it shows open - and lib/games/live.ts meets those with what the stored game opens under the same flags.
// Never spends: the `game-live` turn plans the seat alone (lib/text/router.ts).
// (spark dating-sim WP-B) A live world's scene (`l-<n>`) is asked with the run that holds it: the run is read from the
// store too, and the turn stands on the game with the run's screens beside it.
import { z } from "zod";

import { err, type Result } from "@gt/domain/errors";
import { GAME_MAX, GAME_SLUG_RE, type FlagValue } from "@gt/domain/game";
import { RUN_ID_RE, withRun } from "@gt/domain/gameWorld";

import { readGameNow } from "../../../../../lib/games/jobs.ts";
import { askLive, LIVE_ASK_MAX, LIVE_HISTORY_MAX, LIVE_SAY_MAX, type LiveAnswer } from "../../../../../lib/games/live.ts";
import { liveSlot } from "../../../../../lib/games/liveRate.ts";
import { readRun } from "../../../../../lib/games/runs.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { actorFor } from "./inputs.ts";

const liveInput = z
  .object({
    slug: z.string().regex(GAME_SLUG_RE),
    screenId: z.string().regex(/^(s-[0-9]{1,5}|l-[0-9]{1,4})$/),
    runId: z.string().regex(RUN_ID_RE).optional(),
    flags: z.record(z.string().max(80), z.union([z.boolean(), z.number(), z.string().max(80)])).refine((f) => Object.keys(f).length <= GAME_MAX.flags, `at most ${GAME_MAX.flags} flags`),
    open: z.array(z.string().min(1).max(80)).max(GAME_MAX.choicesPerScreen),
    history: z.array(z.object({ who: z.enum(["player", "role"]), text: z.string().max(LIVE_SAY_MAX) }).strict()).max(LIVE_HISTORY_MAX),
    text: z.string().trim().min(1).max(LIVE_ASK_MAX),
  })
  .strict();

export type LiveInput = z.input<typeof liveInput>;

/** The flags as a state: a key the door read with no value is no flag. */
const stateOf = (flags: Readonly<Record<string, FlagValue | undefined>>): Readonly<Record<string, FlagValue>> =>
  Object.fromEntries(Object.entries(flags).flatMap(([k, v]) => (v === undefined ? [] : [[k, v] as const])));

const ask = action("games live", liveInput, async (i, who): Promise<Result<LiveAnswer | null>> => {
  if (actorFor(who).kind === "agent") return err("refused", "a live screen is played by the owner in the studio, never by an agent");
  const game = readGameNow(i.slug);
  if (!game.ok) return game;
  if (i.screenId.startsWith("l-") && i.runId === undefined) return err("invalid", `${i.screenId} is a live world's scene and is asked with its run`);
  const run = i.runId === undefined ? undefined : readRun(i.slug, i.runId);
  if (run !== undefined && !run.ok) return run;
  return askLive({ game: withRun(game.value, run?.value), screenId: i.screenId, flags: stateOf(i.flags), open: i.open, history: i.history, text: i.text }, { slot: () => liveSlot(i.slug) });
});

export async function liveAction(input: LiveInput): Promise<ActionResult<LiveAnswer | null>> {
  return ask(input);
}
