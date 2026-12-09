"use server";

// THE PIN (tiger C1): a pin from play - the say with its walk, then the walk kept as a pin (lib/games/pin.ts) - and a walk kept
// from the owner's hatch with the failed rolls on it (lib/games/staging.ts keepWalk). The owner's alone: an act-scope token is
// refused, since a pin is the owner's judgement and a kept walk guards against the agent's writes. Nothing here spends. On the
// fixture side the say is filed and nothing is kept: the fixture has no game file to write.
import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";

import { readGameNow } from "../../../../../lib/games/jobs.ts";
import { pinFromPlay, type PinDone } from "../../../../../lib/games/pin.ts";
import { keepWalk } from "../../../../../lib/games/staging.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import type { Principal } from "../../../../../lib/principal.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { serverGames, SIDE } from "../../_port/port.ts";
import { actorFor, type TrackDone } from "./inputs.ts";
import { keepWalkAtInput, pinInput, type KeepWalkAtInput, type PinActInput } from "./pinInputs.ts";

const AGENT = "a pin is the owner's; an agent says through gt_games";

async function gameNow(slug: string): Promise<Result<Game>> {
  if (SIDE !== "fixture") return readGameNow(slug);
  const v = await serverGames().room(slug);
  return v === undefined ? err("not-found", `${slug} is not a game`) : ok(v.game);
}

const pin = action("games pin", pinInput, async (i, who: Principal): Promise<Result<PinDone>> => {
  const actor = actorFor(who);
  if (actor.kind === "agent") return err("refused", AGENT);
  const k = kernel();
  if (!k.ok) return k;
  const g = await gameNow(i.slug);
  if (!g.ok) return g;
  return pinFromPlay(k.value.store, g.value, i, actor, { keep: SIDE !== "fixture" });
});

const keepAt = action("games keep walk", keepWalkAtInput, async (i, who: Principal): Promise<Result<TrackDone>> => {
  if (actorFor(who).kind === "agent") return err("refused", AGENT);
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  const w = await keepWalk(i.slug, { name: i.name, picks: i.picks, screenId: i.screenId, ...(i.fails === undefined ? {} : { fails: i.fails }) }, { by: { kind: "owner", act: "keep walk" } });
  return w.ok ? ok({ updatedAt: w.value.game.updatedAt, findings: w.value.findings.length, id: w.value.id }) : w;
});

export async function pinAction(input: PinActInput): Promise<ActionResult<PinDone>> {
  return pin(input);
}
export async function keepWalkAtAction(input: KeepWalkAtInput): Promise<ActionResult<TrackDone>> {
  return keepAt(input);
}
