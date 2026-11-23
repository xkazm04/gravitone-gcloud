"use server";

// THE ROOM'S RECEIPTS (spark games S2 WP6a): pictures, takes and auditions, each priced first and launched only on the
// owner's confirm. Server Actions through the one action core; the room gets them as props from its page.
//
//   askArt / askLines   lib/games/jobs.ts: the ask prices the work and leaves its record; the receipt IS its token. The
//                       confirm (confirmAsk) finds the record, prices again, and launches only on a matching token, else
//                       answers the fresh ask. DRY unless the owner confirms live.
//   askArtSample /      (S3 WP-L3) an art style's one sample screen, a HUD's three ornaments: game-art work on the
//   askOrnaments        same receipt and confirm (lib/games/lookDraw.ts names it). The look they read is the one the
//                       room shows (../../_port/look.ts shownLook): a game that holds none sends its stand-ins as the
//                       seed the landing writes down.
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
import { askArt, askLines, askLook, confirmAsk, readGameNow, type GameAsk, type GameConfirmed } from "../../../../../lib/games/jobs.ts";
import type { LookScope } from "../../../../../lib/games/lookDraw.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import type { VoiceRoundLaunch } from "../../../../../lib/producers/productionVoices.ts";
import { action } from "../../../../_server/action.ts";
import { holdsLook, shownLook } from "../../_port/look.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { actorFor, artInput, confirmInput, LIVE_REFUSED, lineInput, ornamentsInput, pickInput, roundInput, sampleInput, uncoveredInput, type ArtInput, type ConfirmInput, type LineInput, type OrnamentsInput, type PickInput, type RoundInput, type SampleInput, type UncoveredInput } from "./inputs.ts";

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";
const roundIdNow = (): string => `r-${Date.now().toString(36)}${[...randomBytes(2)].map((b) => BASE36[b % 36] ?? "0").join("")}`;

/** A round's answer, with the round id its receipt was read under (the confirm sends it back). */
export type RoundAnswer = VoiceRoundLaunch & { readonly roundId: string };

const art = action("games ask art", artInput, (i, who): Result<GameAsk> => askArt(i.slug, { kind: "screens", screenIds: [i.screenId] }, { actor: actorFor(who) }));
/** The look a draw reads: the game's own, else the stand-ins the room shows, carried as the seed. */
function seeded<S extends LookScope>(slug: string, scope: S): Result<S> {
  const g = readGameNow(slug);
  if (!g.ok) return g;
  return ok(holdsLook(g.value) ? scope : { ...scope, seed: shownLook(g.value).look });
}
const sample = action("games ask sample", sampleInput, (i, who): Result<GameAsk> => {
  const scope = seeded(i.slug, { kind: "sample" as const, artId: i.artId, ...(i.screenId === undefined ? {} : { screenId: i.screenId }) });
  return scope.ok ? askLook(i.slug, scope.value, { actor: actorFor(who) }) : scope;
});
const ornaments = action("games ask ornaments", ornamentsInput, (i, who): Result<GameAsk> => {
  const scope = seeded(i.slug, { kind: "ornaments" as const, hudId: i.hudId });
  return scope.ok ? askLook(i.slug, scope.value, { actor: actorFor(who) }) : scope;
});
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
export async function askArtSampleAction(input: SampleInput): Promise<ActionResult<GameAsk>> {
  return sample(input);
}
export async function askOrnamentsAction(input: OrnamentsInput): Promise<ActionResult<GameAsk>> {
  return ornaments(input);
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
