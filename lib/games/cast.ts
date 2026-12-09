import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { isCast, NARRATOR, type Game } from "@gt/domain/game";
import type { ReceiptMode } from "@gt/domain/produce";
import { voicePickRefusal } from "@gt/domain/production";
import type { SlateMark, SlateRoundView, VoiceSlate } from "@gt/domain/voiceSlate";
import { retry } from "@gt/kernel/job";
import type { Store } from "@gt/kernel/store";

import { AUDITION_MAX, AUDITION_MIN, auditionRefusal } from "../music/voiceDesign";
import { inFlight, jobIn, operatorOnly, type CastLaunchInput } from "../producers/castLaunch.ts";
import { createdVoiceOf, pickVoice, requestVoiceRound, voicesRequestOf, type VoiceRoundLaunch } from "../producers/productionVoices.ts";
import { requestSlateRound, slatePickedIn, slateRound, type SlateLaunch } from "../producers/voiceSlateRound.ts";
import { markVoice, proposeSlate, type CastRef, type SlateMarkAsk } from "../producers/voiceSlates.ts";
import { castRole } from "./acts.ts";
import { readGameNow } from "./jobs.ts";

// CASTING A GAME'S VOICES: a role's, or the narrator's. Two ways in, one cast out (./acts.ts castRole: the voice, what it
// is, and the engine it was chosen on).
//
// A SLATE (spark game-engine WP-V). The agent searches the Voice Library and proposes a slate of candidates with the lines
// they all read, taken from the role's own script; the owner reads its receipt and confirms; the round records; the owner
// marks, and picks, or asks for the next slate, which the agent writes from the marks. The agent neither confirms, marks
// nor picks: those three refuse any actor but the operator (lib/producers/voiceSlates.ts, voiceSlateRound.ts). A library
// voice is cast by the pick itself. A designed one goes through a create job, which takes a voice slot.
//
// A ROUND OF FIVE designed previews (spark games S2 WP4): the production casting round (lib/producers/productionVoices.ts - design
// previews on ElevenLabs, the owner hears and picks one, the pick's create job makes the vendor voice), owned by a game
// role instead of a production: the request carries `owner: {kind: "game", slug, roleId}` where a production's carries
// its id, and the create job's ending writes `Role.voiceId` through lib/games/acts.ts castRole (mutateGame, under the
// game's lock). No kernel character record is made: a game role's identity is its card and its sheet in game.json.
//
// Receipt first, as productions: no token answers the receipt; the token launches. DRY is whatever mode the owner
// confirms and GRAVITONE_DRY_ONLY forces it; a dry round's previews are silence and a dry create writes the stand-in
// voice id (`dry-voice-<candidate>`), which the vendor door refuses as an ElevenLabs id, so no line is ever bought in it.
// The vendor calls run in-process over fetch: nothing here spawns a shell.

/** The role's own lines, in screen order, as an audition script: whole lines up to the design call's maximum. */
export function auditionOf(g: Game, roleId: string): string {
  let out = "";
  for (const s of g.screens) {
    for (const l of s.lines) {
      if (l.roleId !== roleId) continue;
      const next = out === "" ? l.text.trim() : `${out} ${l.text.trim()}`;
      if (next.length > AUDITION_MAX) return out;
      out = next;
    }
  }
  return out;
}

export type GameRoundAsk = {
  readonly slug: string;
  readonly roleId: string;
  readonly roundId: string;
  /** The voice in words; absent, the role's card. */
  readonly brief?: string;
  /** The audition line; absent, the role's own lines (auditionOf). */
  readonly script?: string;
  readonly mode: ReceiptMode;
  readonly by: string;
  readonly actor: Actor;
  readonly dryOnly: boolean;
  /** Absent: answer with the receipt and launch nothing. */
  readonly token?: string;
  readonly now?: number;
};

/** Who is being cast: a role by its card, or the narrator by the game it tells. */
type Castable = { readonly game: Game; readonly name: string; readonly brief: string; readonly cast: boolean; /** What the vendor lists a created voice as. */ readonly voiceName: string };

function castable(slug: string, roleId: string): Result<Castable> {
  const g = readGameNow(slug);
  if (!g.ok) return g;
  if (g.value.readOnly !== undefined) return err("refused", `${slug} is read-only here: the device ${g.value.readOnly.ownerName ?? g.value.readOnly.owner} owns it`);
  const { title, narrator, concepts } = g.value;
  // Every game has a narrator, so the voice is named by the game.
  if (roleId === NARRATOR) return ok({ game: g.value, name: "Narrator", brief: `The narrator of ${title}. ${concepts.find((c) => c.picked)?.premise ?? ""}`.trim().slice(0, 1000), cast: narrator !== undefined && isCast(narrator), voiceName: `${title} narrator`.slice(-80) });
  const role = g.value.roles.find((r) => r.id === roleId);
  return role === undefined ? err("not-found", `${slug} has no role ${roleId}`) : ok({ game: g.value, name: role.name, brief: `${role.name}: ${role.card}`, cast: isCast(role), voiceName: role.name.slice(0, 80) });
}

/** A voice round for a game role: the receipt, then (with its token) the launch. */
export function requestGameVoiceRound(store: Store, ask: GameRoundAsk): Result<VoiceRoundLaunch> {
  const c = castable(ask.slug, ask.roleId);
  if (!c.ok) return c;
  const script = (ask.script ?? auditionOf(c.value.game, ask.roleId)).trim();
  if (script.length < AUDITION_MIN) return err("refused", `${ask.slug}: ${c.value.name} has ${script.length} characters of lines; an audition needs ${AUDITION_MIN}`);
  const tagged = auditionRefusal(script);
  if (tagged !== undefined) return err("refused", tagged);
  return requestVoiceRound(store, {
    owner: { kind: "game", slug: ask.slug, roleId: ask.roleId },
    roleId: ask.roleId,
    roundId: ask.roundId,
    brief: ask.brief ?? c.value.brief,
    script,
    mode: ask.mode,
    by: ask.by,
    actor: ask.actor,
    dryOnly: ask.dryOnly,
    ...(ask.token === undefined ? {} : { token: ask.token }),
    ...(ask.now === undefined ? {} : { now: ask.now }),
  });
}

export type GamePickAsk = {
  readonly roundJobId: string;
  readonly candidateId: string;
  /** When the owner played the preview: no play, no pick. */
  readonly heardAt?: string;
  readonly by: string;
  readonly actor: Actor;
  readonly mode: ReceiptMode;
  readonly dryOnly: boolean;
};

/** The owner's pick of a game round's preview: the create job, whose ending writes the role's voiceId. */
export function pickGameVoice(store: Store, ask: GamePickAsk): Result<{ readonly jobId: string }> {
  const req = voicesRequestOf(store, ask.roundJobId);
  if (!req.ok) return req;
  const owner = req.value.owner;
  if (owner === undefined) return err("refused", `voice: ${ask.roundJobId} casts a production, not a game`);
  const c = castable(owner.slug, owner.roleId);
  if (!c.ok) return c;
  return pickVoice(store, { ...ask, name: c.value.voiceName });
}

/* ── The slate ────────────────────────────────────────────────────────────── */

const refOf = (slug: string, roleId: string): CastRef => ({ owner: { kind: "game", slug, roleId }, roleId });

/** Everything a role says, in screen order: what a slate's lines are taken from. */
export const scriptOf = (g: Game, roleId: string): readonly string[] => g.screens.flatMap((s) => s.lines.filter((l) => l.roleId === roleId).map((l) => l.text.trim()));

/** A slate for a role or the narrator, from a model's words. It buys nothing. */
export function proposeGameSlate(store: Store, p: { readonly slug: string; readonly roleId: string; readonly ask: unknown; readonly by: string; readonly actor: Actor; readonly now?: number }): Result<VoiceSlate> {
  const c = castable(p.slug, p.roleId);
  if (!c.ok) return c;
  const script = scriptOf(c.value.game, p.roleId);
  if (script.length === 0) return err("refused", `${p.slug}: ${c.value.name} has no lines yet, and an audition reads the role's own`);
  return proposeSlate(store, refOf(p.slug, p.roleId), { ask: p.ask, script: script.join("\n"), by: p.by, actor: p.actor, ...(p.now === undefined ? {} : { now: p.now }) });
}

/** The slate's receipt with its characters per candidate and in all, then (with the token, from the owner) its recording. */
export function requestGameSlate(store: Store, at: { readonly slug: string; readonly roleId: string; readonly slateId?: string }, input: CastLaunchInput): Result<SlateLaunch> {
  const c = castable(at.slug, at.roleId);
  return c.ok ? requestSlateRound(store, refOf(at.slug, at.roleId), at.slateId, input) : c;
}

/** A slate as it stands, the owner's marks on it: the newest, or the one named. */
export const gameSlate = (store: Store, slug: string, roleId: string, slateId?: string): Result<SlateRoundView> => slateRound(store, refOf(slug, roleId), slateId);

export const markGameVoice = (store: Store, slug: string, roleId: string, m: SlateMarkAsk): Result<readonly SlateMark[]> => markVoice(store, refOf(slug, roleId), m);

export type SlatePickAsk = { readonly slug: string; readonly roleId: string; readonly slateId: string; readonly voiceId: string; readonly heardAt?: string; readonly by: string; readonly actor: Actor; readonly dryOnly: boolean };
/** `cast`: the voice is on the role now. `creating`: it will be, when the create job lands. */
export type SlatePick = { readonly kind: "cast"; readonly voiceId: string } | { readonly kind: "creating"; readonly jobId: string };

/** The owner's pick among a slate's voices. */
export async function pickGameSlate(store: Store, a: SlatePickAsk): Promise<Result<SlatePick>> {
  const can = operatorOnly(a.actor, "picks a cast voice");
  if (!can.ok) return can;
  const unheard = voicePickRefusal(a.heardAt === undefined ? {} : { heardAt: a.heardAt });
  if (unheard !== undefined) return err("refused", unheard);
  const c = castable(a.slug, a.roleId);
  if (!c.ok) return c;
  const name = c.value.voiceName;
  const read = store.read((r) => {
    const v = slatePickedIn(r, refOf(a.slug, a.roleId), a.slateId, a.voiceId, name);
    return v.ok ? ok({ v: v.value, held: jobIn(r, `${v.value.jobId}:create-${a.voiceId}`) }) : v;
  });
  if (!read.ok) return read;
  if (!read.value.ok) return read.value;
  const { v, held } = read.value.value;
  if (v.dry && c.value.cast) return err("refused", `${a.slug}: ${c.value.name} is already cast; a dry round's silence does not replace that voice`);
  const write = async (voiceId: string): Promise<Result<SlatePick>> => {
    const saved = await castRole(a.slug, a.roleId, { voiceId, voice: v.facts, dry: v.dry }, { by: { kind: "owner", act: "cast voice" } });
    return saved.ok ? ok({ kind: "cast", voiceId }) : saved;
  };
  if (v.source === "library") return write(v.voiceId);
  if (held === undefined) {
    const made = pickVoice(store, { roundJobId: v.jobId, candidateId: a.voiceId, name, ...(a.heardAt === undefined ? {} : { heardAt: a.heardAt }), by: a.by, actor: a.actor, mode: v.dry ? "dry" : "live", dryOnly: a.dryOnly });
    return made.ok ? ok({ kind: "creating", jobId: made.value.jobId }) : made;
  }
  // Picked before. A voice already made is cast again without a second slot; a create that failed (no free slot) is retried.
  if (held.state === "done") {
    const made = createdVoiceOf(store, held.id);
    return made.ok ? write(made.value.voiceId) : made;
  }
  if (inFlight(held.state)) return ok({ kind: "creating", jobId: held.id });
  const again = retry(store, held.id, a.actor);
  return again.ok ? ok({ kind: "creating", jobId: held.id }) : again;
}
