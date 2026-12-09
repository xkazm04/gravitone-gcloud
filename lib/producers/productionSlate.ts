import { createHash } from "node:crypto";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { Job } from "@gt/domain/job";
import { voicePickRefusal, type ProductionId, type ProductionRole } from "@gt/domain/production";
import type { SlateMark, SlateRoundView } from "@gt/domain/voiceSlate";
import type { PlanLine } from "@gt/kernel/records/receipt";
import { completeCastIn, recordPickIn, roundsOf, setAuditionIn, setCastJobIn, setVoiceJobIn, type PickInput, type StoredRound } from "@gt/kernel/productions/cast";
import { readProduction } from "@gt/kernel/productions/store";
import type { Reader, Store, Tx } from "@gt/kernel/store";

import { auditionRefusal } from "../music/voiceDesign.ts";
import { afterWrite } from "../knowhow/hook.ts";
import { inFlight, jobIn, launch, operatorOnly, type CastLaunch, type CastLaunchInput } from "./castLaunch.ts";
import { beatsOf, castJobId, enqueueCast, ESTIMATES, PRODUCTION_CAST_LANE, seatOption } from "./productionCastJob.ts";
import { enqueueVoiceRoundIn, voiceRoundJobId, voiceRoundLine, type VoiceRoundAsk } from "./productionVoices.ts";
import { slatePickedIn, slatePlanIn, slateRound, slateViewIn, type SlateLaunch, type SlatePicked } from "./voiceSlateRound.ts";
import { laidClipIn, markVoice, recordingsIn, slatesIn, workIn, type CastRef, type SlateMarkAsk } from "./voiceSlates.ts";

// A PRODUCTION'S SLATES (spark game-engine WP-V), beside its casting rounds (./productionCast.ts):
//
//   requestSlate        the text seat writes a slate for a role (./productionSlateActs.ts). Two turns, no voice bought.
//   the round's open    a role whose newest slate is not recorded hears THAT slate instead of five designed voices.
//   requestSlateVoices  the open round hears the newest slate: the one that answers the owner's marks, or the same one
//                       again after a candidate failed. Its five faces stay as they are.
//   the pick            a library voice exists, so the role is cast in the pick's own transaction. A designed one goes
//                       through the create job as before.
//
// THE ROLE'S LINE becomes the words of the clip that was picked: the cut lays that clip, and lists that line beside it.

const refOf = (productionId: ProductionId, roleId: string): CastRef => ({ productionId, roleId });
const digest = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 12);

function openRole(r: Reader, id: ProductionId, roleId: string): Result<{ readonly role: ProductionRole; readonly logline: string; readonly beats: readonly string[] }> {
  const p = readProduction(r, id);
  if (p === undefined) return err("not-found", `production: no ${id}`);
  if (p.stage !== "casting") return err("refused", `cast: ${id} is at ${p.stage}; voices are cast at casting`);
  const role = p.roles.find((x) => x.id === roleId);
  if (role === undefined) return err("not-found", `cast: ${id} has no role ${roleId}`);
  return role.cast === undefined ? ok({ role, logline: p.board.logline, beats: beatsOf(p) }) : err("refused", `cast: ${role.name} is cast; re-cast the role to hear other voices`);
}

/** The seat writes a role's slate: the first, or the one that answers the marks on the last one heard. */
export function requestSlate(store: Store, id: ProductionId, roleId: string, input: CastLaunchInput): Result<CastLaunch> {
  return launch(store, input, (r) => {
    const open = openRole(r, id, roleId);
    if (!open.ok) return open;
    const { role, logline, beats } = open.value;
    const ref = refOf(id, roleId);
    if (slatesIn(r, ref).some((s) => recordingsIn(r, ref, s.id).some((x) => inFlight(x.job.state)))) return err("refused", `cast: ${role.name}'s slate is being recorded`);
    let n = 1;
    for (let held = jobIn(r, castJobId(id, `slate-${roleId}-${n}`)); held !== undefined; held = jobIn(r, castJobId(id, `slate-${roleId}-${n}`))) {
      if (inFlight(held.state)) return err("refused", `cast: ${role.name}'s slate is being written`);
      n += 1;
    }
    const job = castJobId(id, `slate-${roleId}-${n}`);
    const line: PlanLine = { key: `slate:${id}/${roleId}.${n}@${digest(role.brief)}`, label: `casting slate · ${role.name}`, lane: PRODUCTION_CAST_LANE, units: 2, option: seatOption(), after: [], order: 0, status: "pending" };
    return ok({
      lines: [line],
      lane: "article",
      apply: (t, mode) => {
        enqueueCast(t, input, id, job, mode, { act: "slate", productionId: id, roleId, role: role.name, brief: role.brief, logline, beats: [...beats], estimates: ESTIMATES });
        setCastJobIn(t, id, `slate:${roleId}`, job);
        return job;
      },
    });
  });
}

/* ── What a round hears ───────────────────────────────────────────────────── */

export type RoundVoices = { readonly lines: readonly PlanLine[]; readonly jobId: string; readonly key: string; readonly apply: (t: Tx, mode: Job["mode"]) => void };

/** A new round's voices: the role's newest slate when nobody has heard it, else five designed from the role's brief. */
export function roundVoicesIn(r: Reader, id: ProductionId, role: ProductionRole, roundId: string, input: CastLaunchInput): Result<RoundVoices> {
  const ref = refOf(id, role.id);
  const newest = slatesIn(r, ref).at(-1);
  if (newest !== undefined && recordingsIn(r, ref, newest.id).length === 0) {
    const p = slatePlanIn(r, ref, newest.id, { ...input, roundId });
    return p.ok ? ok({ lines: p.value.lines, jobId: p.value.jobId, key: newest.id, apply: (t, mode) => void p.value.apply(t, mode) }) : p;
  }
  if (role.auditionScript === undefined) return err("refused", `cast: ${role.name} has no audition line yet; write one first`);
  const refused = auditionRefusal(role.auditionScript);
  if (refused !== undefined) return err("refused", refused);
  const ask: VoiceRoundAsk = { productionId: id, roleId: role.id, roundId, brief: role.brief, script: role.auditionScript, mode: input.mode, by: input.by, actor: input.actor, dryOnly: input.dryOnly };
  return ok({ lines: [voiceRoundLine(ask)], jobId: voiceRoundJobId(id, role.id, roundId), key: role.auditionScript, apply: (t, mode) => void enqueueVoiceRoundIn(t, ask, mode) });
}

/** The role's open round hears its newest slate: the receipt, then the recording. */
export function requestSlateVoices(store: Store, id: ProductionId, roleId: string, input: CastLaunchInput): Result<SlateLaunch> {
  if (input.token !== undefined) {
    const can = operatorOnly(input.actor, "confirms a slate's receipt");
    if (!can.ok) return can;
  }
  let bill: SlateLaunch["bill"] = { candidates: [], characters: 0 };
  const r = launch(store, input, (reader) => {
    const open = openRole(reader, id, roleId);
    if (!open.ok) return open;
    const round = roundsOf(reader, id).filter((x) => x.roleId === roleId).at(-1);
    if (round === undefined) return err("refused", `cast: ${open.value.role.name} has no round yet; opening one hears the slate`);
    if (inFlight(jobIn(reader, round.voiceJobId)?.state)) return err("refused", `cast: ${open.value.role.name}'s voices are still being recorded`);
    if (round.dry !== (input.mode === "dry")) return err("refused", `cast: ${round.id} is a ${round.dry ? "dry" : "live"} round; its voices are ${round.dry ? "dry" : "live"} too`);
    const p = slatePlanIn(reader, refOf(id, roleId), undefined, { ...input, roundId: round.id });
    if (!p.ok) return p;
    bill = p.value.bill;
    return ok({
      ...p.value,
      apply: (t, mode) => {
        const job = p.value.apply(t, mode);
        setVoiceJobIn(t, id, round.id, job);
        return job;
      },
    });
  });
  return r.ok ? ok({ ...r.value, bill }) : r;
}

/** A role's slate as it stands: the newest, or the one named. */
export const productionSlate = (store: Store, id: ProductionId, roleId: string, slateId?: string): Result<SlateRoundView> => slateRound(store, refOf(id, roleId), slateId);

/** Every slate of each role named, oldest first. A role with none is an empty list. */
export function productionSlates(store: Store, id: ProductionId, roleIds: readonly string[]): Result<Readonly<Record<string, readonly SlateRoundView[]>>> {
  return store.read((r) =>
    Object.fromEntries(
      roleIds.map((roleId) => {
        const ref = refOf(id, roleId);
        return [roleId, slatesIn(r, ref).map((s) => slateViewIn(r, ref, s))];
      }),
    ),
  );
}

export const markProductionVoice = (store: Store, id: ProductionId, roleId: string, m: SlateMarkAsk): Result<readonly SlateMark[]> => markVoice(store, refOf(id, roleId), m);

/* ── The pick ─────────────────────────────────────────────────────────────── */

export type SlateVoicePick = { readonly picked: SlatePicked; /** The words of the clip the cut will lay. */ readonly words: string };

/** The slate voice a production's pick names; undefined when the round heard five designed voices. */
export function slateVoiceIn(r: Reader, id: ProductionId, round: StoredRound, voice: string, name: string): Result<SlateVoicePick | undefined> {
  if (voice.startsWith("voice-")) return ok(undefined);
  const work = workIn(r, round.voiceJobId);
  if (!work.ok) return work;
  const picked = slatePickedIn(r, refOf(id, round.roleId), work.value.slate.id, voice, name);
  if (!picked.ok) return picked;
  const clip = laidClipIn(r, round.voiceJobId, voice);
  return clip.ok ? ok({ picked: picked.value, words: clip.value.words }) : clip;
}

/** The pick of a library voice: recorded and cast in one transaction, with nothing to create. */
export function castLibraryVoice(store: Store, round: StoredRound, pick: PickInput, v: SlateVoicePick, actor: Actor): Result<void> {
  if (v.picked.source !== "library") return err("internal", `voice: ${pick.voice} is designed and must be created`);
  const { voiceId, facts, dry } = v.picked;
  const heardAt = round.heard[pick.voice];
  const unheard = voicePickRefusal(heardAt === undefined ? {} : { heardAt });
  if (unheard !== undefined) return err("refused", unheard);
  const done = store.tx((t) => {
    setAuditionIn(t, pick.productionId, round.roleId, v.words);
    recordPickIn(t, pick, actor);
    return completeCastIn(t, { productionId: pick.productionId, roundId: pick.roundId, voice: pick.voice, voiceId, facts, dry }, actor);
  });
  if (!done.ok) return done;
  if (done.value !== undefined) afterWrite("character", done.value.character.id, store);
  return ok(undefined);
}
