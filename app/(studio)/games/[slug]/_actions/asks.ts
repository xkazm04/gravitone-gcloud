"use server";

// THE ROOM'S RECEIPTS (spark games S2 WP6a): pictures, takes and auditions, each priced first and launched only on the
// owner's confirm. Server Actions through the one action core; the room gets them as props from its page.
//
//   askArt / askLines   lib/games/jobs.ts: the ask prices the work and leaves its record; the receipt IS its token. The
//                       confirm (confirmAsk) finds the record, prices again, and launches only on a matching token, else
//                       answers the fresh ask. DRY unless the owner confirms live.
//   voice round / pick  lib/games/cast.ts: the production casting round owned by a game role. Without a token the round
//                       answers its receipt; the confirm carries the token (and the round id the receipt was read under)
//                       back. The pick launches the create job whose ending writes the role's voiceId.
//
// LIVE IS REFUSED under GRAVITONE_DRY_ONLY=1 here, before the store is asked, in the kernel's own words - and live is
// otherwise armed by the kernel's own gate (armLive) inside the confirm. An agent never confirms: confirmAsk and
// pickVoice refuse any actor that is not the owner (./inputs.ts actorFor).
import { randomBytes } from "node:crypto";

import { err, ok, type Result } from "@gt/domain/errors";
import { dryOnlyFrom } from "@gt/kernel/dryrun";

import { requestGameVoiceRound, pickGameVoice } from "../../../../../lib/games/cast.ts";
import { askArt, askLines, confirmAsk, type GameAsk, type GameConfirmed } from "../../../../../lib/games/jobs.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import type { VoiceRoundLaunch } from "../../../../../lib/producers/productionVoices.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { actorFor, artInput, confirmInput, LIVE_REFUSED, lineInput, pickInput, roundInput, uncoveredInput, type ArtInput, type ConfirmInput, type LineInput, type PickInput, type RoundInput, type UncoveredInput } from "./inputs.ts";

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";
const roundIdNow = (): string => `r-${Date.now().toString(36)}${[...randomBytes(2)].map((b) => BASE36[b % 36] ?? "0").join("")}`;

/** A round's answer, with the round id its receipt was read under (the confirm sends it back). */
export type RoundAnswer = VoiceRoundLaunch & { readonly roundId: string };

const art = action("games ask art", artInput, (i, who): Result<GameAsk> => askArt(i.slug, { kind: "screens", screenIds: [i.screenId] }, { actor: actorFor(who) }));
const line = action("games ask line", lineInput, (i, who): Result<GameAsk> => askLines(i.slug, { kind: "line", screenId: i.screenId, lineId: i.lineId }, { actor: actorFor(who) }));
const uncovered = action("games ask uncovered", uncoveredInput, (i, who): Result<GameAsk> => askLines(i.slug, { kind: "uncovered" }, { actor: actorFor(who) }));
const confirm = action("games confirm", confirmInput, (i, who): Result<GameConfirmed> => {
  const dryOnly = dryOnlyFrom(process.env);
  if (i.mode === "live" && dryOnly) return err("refused", LIVE_REFUSED, { detail: "dry-only" });
  return confirmAsk(i.receiptId, i.mode, { actor: actorFor(who), dryOnly });
});
const round = action("games voice round", roundInput, (i, who): Result<RoundAnswer> => {
  const dryOnly = dryOnlyFrom(process.env);
  if (i.mode === "live" && dryOnly) return err("refused", LIVE_REFUSED, { detail: "dry-only" });
  const k = kernel();
  if (!k.ok) return k;
  const actor = actorFor(who);
  const roundId = i.roundId ?? roundIdNow();
  const r = requestGameVoiceRound(k.value.store, { slug: i.slug, roleId: i.roleId, roundId, mode: i.mode, by: actor.id, actor, dryOnly, ...(i.token === undefined ? {} : { token: i.token }) });
  return r.ok ? ok({ ...r.value, roundId }) : r;
});
const pick = action("games voice pick", pickInput, (i, who): Result<{ readonly jobId: string }> => {
  const dryOnly = dryOnlyFrom(process.env);
  if (i.mode === "live" && dryOnly) return err("refused", LIVE_REFUSED, { detail: "dry-only" });
  const k = kernel();
  if (!k.ok) return k;
  const actor = actorFor(who);
  return pickGameVoice(k.value.store, { roundJobId: i.roundJobId, candidateId: i.candidateId, by: actor.id, actor, mode: i.mode, dryOnly, ...(i.heardAt === undefined ? {} : { heardAt: i.heardAt }) });
});

export async function askArtAction(input: ArtInput): Promise<ActionResult<GameAsk>> {
  return art(input);
}
export async function askLineAction(input: LineInput): Promise<ActionResult<GameAsk>> {
  return line(input);
}
export async function askUncoveredAction(input: UncoveredInput): Promise<ActionResult<GameAsk>> {
  return uncovered(input);
}
export async function confirmAskAction(input: ConfirmInput): Promise<ActionResult<GameConfirmed>> {
  return confirm(input);
}
export async function voiceRoundAction(input: RoundInput): Promise<ActionResult<RoundAnswer>> {
  return round(input);
}
export async function pickVoiceAction(input: PickInput): Promise<ActionResult<{ readonly jobId: string }>> {
  return pick(input);
}
