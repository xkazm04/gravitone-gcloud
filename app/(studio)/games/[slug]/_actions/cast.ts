"use server";

// CASTING A SPEAKER FROM THE ROOM (spark game-engine WP-V2): its rounds read whole for the open board, and the owner's
// three acts on one - record, mark, pick - each a lib/games/cast.ts call. Server Actions through the one action core.
//
//   casting   every round of a role or the narrator, through ../../_port.
//   record    without a token the receipt and its characters; with it, the recording. The token is read per mode.
//   mark      keep, no, words, or neither, which takes the mark back.
//   pick      a library voice is cast at once; a designed one by its create job, which takes a voice slot.
//
// The record, the marks and the pick are the owner's: an act-scope token is refused by the casting itself, in its words
// (./inputs.ts actorFor). LIVE IS REFUSED under GRAVITONE_DRY_ONLY=1 before the store is asked. The agent's half, the slate
// itself, comes through the MCP door.
import { err, ok, type Result } from "@gt/domain/errors";
import type { SlateMark } from "@gt/domain/voiceSlate";
import { dryOnlyFrom } from "@gt/kernel/dryrun";
import type { Store } from "@gt/kernel/store";

import { markGameVoice, pickGameSlate, requestGameSlate, type SlatePick } from "../../../../../lib/games/cast.ts";
import type { GameCasting } from "../../../../../lib/games/castRead.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import type { SlateLaunch } from "../../../../../lib/producers/voiceSlateRound.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { serverGames, SIDE } from "../../_port/port.ts";
import { actorFor, castingInput, LIVE_REFUSED, markVoiceInput, pickSlateInput, recordSlateInput, type CastingInput, type MarkVoiceInput, type PickSlateInput, type RecordSlateInput } from "./inputs.ts";

/** The store an act writes. The fixture universe's round is a literal: there is no record to act on. */
function record(): Result<Store> {
  if (SIDE === "fixture") return err("refused", "the fixture side has no casting to act on (GRAVITONE_PRODUCE_SIDE=fixture)");
  const k = kernel();
  return k.ok ? ok(k.value.store) : k;
}

const casting = action("games casting", castingInput, async (i): Promise<Result<GameCasting>> => {
  const c = await serverGames().casting(i.slug, i.roleId);
  return c === undefined ? err("not-found", `${i.slug} has no speaker ${i.roleId}`) : ok(c);
});
const recordRound = action("games record slate", recordSlateInput, (i, who): Result<SlateLaunch> => {
  const dryOnly = dryOnlyFrom(process.env);
  if (i.mode === "live" && dryOnly) return err("refused", LIVE_REFUSED, { detail: "dry-only" });
  const s = record();
  if (!s.ok) return s;
  const actor = actorFor(who);
  return requestGameSlate(s.value, { slug: i.slug, roleId: i.roleId, slateId: i.slateId }, { mode: i.mode, by: actor.id, actor, dryOnly, ...(i.token === undefined ? {} : { token: i.token }) });
});
const mark = action("games mark voice", markVoiceInput, (i, who): Result<readonly SlateMark[]> => {
  const s = record();
  if (!s.ok) return s;
  return markGameVoice(s.value, i.slug, i.roleId, { slateId: i.slateId, voiceId: i.voiceId, actor: actorFor(who), ...(i.verdict === undefined ? {} : { verdict: i.verdict }), ...(i.words === undefined ? {} : { words: i.words }) });
});
const pick = action("games pick slate voice", pickSlateInput, async (i, who): Promise<Result<SlatePick>> => {
  const s = record();
  if (!s.ok) return s;
  const actor = actorFor(who);
  return pickGameSlate(s.value, { slug: i.slug, roleId: i.roleId, slateId: i.slateId, voiceId: i.voiceId, by: actor.id, actor, dryOnly: dryOnlyFrom(process.env), ...(i.heardAt === undefined ? {} : { heardAt: i.heardAt }) });
});

export async function castingAction(input: CastingInput): Promise<ActionResult<GameCasting>> {
  return casting(input);
}
export async function recordSlateAction(input: RecordSlateInput): Promise<ActionResult<SlateLaunch>> {
  return recordRound(input);
}
export async function markVoiceAction(input: MarkVoiceInput): Promise<ActionResult<readonly SlateMark[]>> {
  return mark(input);
}
export async function pickSlateAction(input: PickSlateInput): Promise<ActionResult<SlatePick>> {
  return pick(input);
}
