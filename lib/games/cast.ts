import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { NARRATOR, type Game, type Role } from "@gt/domain/game";
import type { ReceiptMode } from "@gt/domain/produce";
import type { Store } from "@gt/kernel/store";

import { AUDITION_MAX, AUDITION_MIN, auditionRefusal } from "../music/voiceDesign";
import { pickVoice, requestVoiceRound, voicesRequestOf, type VoiceRoundLaunch } from "../producers/productionVoices.ts";
import { readGameNow } from "./jobs.ts";

// CASTING A GAME'S ROLE (spark games S2 WP4): the production casting round (lib/producers/productionVoices.ts - design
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

function castable(slug: string, roleId: string): Result<{ readonly game: Game; readonly role: Role }> {
  const g = readGameNow(slug);
  if (!g.ok) return g;
  if (g.value.readOnly !== undefined) return err("refused", `${slug} is read-only here: the device ${g.value.readOnly.ownerName ?? g.value.readOnly.owner} owns it`);
  if (roleId === NARRATOR) return err("refused", `${slug}: the narrator speaks in the catalog's narration voice and is not cast`);
  const role = g.value.roles.find((r) => r.id === roleId);
  return role === undefined ? err("not-found", `${slug} has no role ${roleId}`) : ok({ game: g.value, role });
}

/** A voice round for a game role: the receipt, then (with its token) the launch. */
export function requestGameVoiceRound(store: Store, ask: GameRoundAsk): Result<VoiceRoundLaunch> {
  const c = castable(ask.slug, ask.roleId);
  if (!c.ok) return c;
  const script = (ask.script ?? auditionOf(c.value.game, ask.roleId)).trim();
  if (script.length < AUDITION_MIN) return err("refused", `${ask.slug}: ${c.value.role.name} has ${script.length} characters of lines; an audition needs ${AUDITION_MIN}`);
  const tagged = auditionRefusal(script);
  if (tagged !== undefined) return err("refused", tagged);
  return requestVoiceRound(store, {
    owner: { kind: "game", slug: ask.slug, roleId: ask.roleId },
    roleId: ask.roleId,
    roundId: ask.roundId,
    brief: ask.brief ?? `${c.value.role.name}: ${c.value.role.card}`,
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
  return pickVoice(store, { ...ask, name: c.value.role.name });
}
