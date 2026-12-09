// THE ROOM'S ACT INPUTS AND WHO ACTS (spark games S2 WP6a): the doors every games Server Action reads its input
// through (../_actions/acts.ts, ./asks.ts), and the ledger actor a principal acts as. A plain module: a "use server"
// file may export only async functions, so the schemas live here.
//
// WHO: a session is the owner (lib/principal.ts actorOf). An act-scope CLI token is an agent, whatever door it came
// through - an action reached with one acts as `{kind: "agent"}`, so confirmAsk and pickVoice refuse it in their own
// words (agents never confirm spend; a session never resolves to a token today, and this keeps it so if one ever does).
import { z } from "zod";

import type { Actor } from "@gt/domain/event";
import { GAME_MAX } from "@gt/domain/game";
import { GAME_SLUG_RE } from "@gt/domain/game.schema";
import { hudStyleSchema } from "@gt/domain/gameLook.schema";
import { gameMechanicsSchema } from "@gt/domain/gameMechanics.schema";
import { LINE_STAGING_FIELDS, PLACE_FIELDS, STAGING_FIELDS } from "@gt/domain/gameOwned";
import { TRACK_KINDS } from "@gt/domain/gameStaging";
import { receiptModeSchema } from "@gt/domain/produce.schema";

import type { MechanicsChange } from "../../../../../lib/games/rules.ts";
import { actorOf, type Principal } from "../../../../../lib/principal.ts";

export function actorFor(who: Principal): Actor {
  return who.kind === "cli-token" ? { kind: "agent", id: who.name } : actorOf(who);
}

export const LIVE_REFUSED = "live is refused: GRAVITONE_DRY_ONLY=1 - this process may only run dry";

const slug = z.string().regex(GAME_SLUG_RE);
const screenId = z.string().regex(/^s-[0-9]{1,5}$/);
const id = z.string().min(1).max(80);

export const editInput = z.strictObject({ slug, screenId, lineId: id, text: z.string().trim().min(1).max(2000).optional(), direction: z.string().max(80).optional(), expectUpdatedAt: z.string().max(40).optional() });
export const takeInput = z.strictObject({ slug, screenId, lineId: id, takeId: id });
export const variantInput = z.strictObject({ slug, screenId, variantId: id });
export const keepInput = z.strictObject({ slug, proposalId: id, kept: z.array(z.number().int().min(0).max(9)).min(1).max(3) });
export const dropInput = z.strictObject({ slug, proposalId: id });
export const sayInput = z.strictObject({ slug, text: z.string().trim().min(1).max(2000), focus: screenId.optional() });

// The look (WP-L1): a pick names a HUD, art style or shell, or null for none; a kept tweak is a whole HudStyle through the
// look's own door. Each carries the stamp the room read, so a game moved on since is a conflict.
const lookId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const expectUpdatedAt = z.string().max(40).optional();
export const pickLookInput = z.strictObject({ slug, id: lookId.nullable(), expectUpdatedAt });
export const readShellInput = z.strictObject({ slug, id: lookId });
export const saveTweakInput = z.strictObject({ slug, parentId: lookId, hud: hudStyleSchema, expectUpdatedAt });
export const dropHudInput = z.strictObject({ slug, id: lookId, expectUpdatedAt });

// The game's sound (spark game-engine WP-C): which kept take, how the game plays it, and its name there. Whether a loop
// fits the take is lib/games/tracks.ts's to say: the length is the take's.
const loopPoint = z.number().finite().min(0).max(3600).optional();
export const addTrackInput = z.strictObject({ slug, takeId: id, kind: z.enum(TRACK_KINDS), name: z.string().trim().min(1).max(60), loopFrom: loopPoint, loopTo: loopPoint, gainDb: z.number().finite().min(-40).max(12).optional(), expectUpdatedAt });
export const dropTrackInput = z.strictObject({ slug, trackId: lookId, expectUpdatedAt });

// The staging (spark game-engine WP-E): one field of a screen, line or location. Whether the value is one the field takes is
// the game door's to say, and whether the game has the track lib/games/staging.ts's.
const spot = z.discriminatedUnion("on", [
  z.strictObject({ on: z.literal("screen"), id: screenId, field: z.enum(STAGING_FIELDS) }),
  z.strictObject({ on: z.literal("line"), screenId, id: lookId, field: z.enum(LINE_STAGING_FIELDS) }),
  z.strictObject({ on: z.literal("location"), id: lookId, field: z.enum(PLACE_FIELDS) }),
]);
export const stageInput = z.strictObject({ slug, spot, value: lookId.nullable() });
export const handBackInput = z.strictObject({ slug, spot });
export const gameInput = z.strictObject({ slug });
export const keepWalkInput = z.strictObject({ slug, name: z.string().trim().min(1).max(GAME_MAX.title), picks: z.array(lookId).max(500), screenId });
export const dropWalkInput = z.strictObject({ slug, id: lookId });

// The rules (spark game-mechanics WP-5): the mechanics whole, or a patch whose null switches one off. Each mechanic's params
// are its door's (@gt/domain/gameMechanics.schema); lib/games/rules.ts writes the result through the game's door.
const on = gameMechanicsSchema.shape;
const patch = z.strictObject({
  counters: on.counters.unwrap().nullable().optional(),
  trust: on.trust.unwrap().nullable().optional(),
  checks: on.checks.unwrap().nullable().optional(),
  flowchart: on.flowchart.unwrap().nullable().optional(),
  live: on.live.unwrap().nullable().optional(),
  // spark dating-sim WP-E: the Rules desk tunes the heart's values and the live world's paints per run too.
  heart: on.heart.unwrap().nullable().optional(),
  world: on.world.unwrap().nullable().optional(),
});
export const setMechanicsInput = z.union([z.strictObject({ slug, mechanics: gameMechanicsSchema, expectUpdatedAt }), z.strictObject({ slug, patch, expectUpdatedAt })]);

export const artInput = z.strictObject({ slug, screenId });
// The look's draws (S3 WP-L3): an art style's sample (on the named screen, else the game's start or first pictured)
// and a HUD's three ornaments.
export const sampleInput = z.strictObject({ slug, artId: lookId, screenId: screenId.optional() });
export const ornamentsInput = z.strictObject({ slug, hudId: lookId });
export const lineInput = z.strictObject({ slug, screenId, lineId: id });
export const uncoveredInput = z.strictObject({ slug });
export const confirmInput = z.strictObject({ receiptId: z.string().min(1).max(80), mode: receiptModeSchema });
// The casting (spark game-engine WP-V2). Whether a slate holds the voice, and whether it was recorded, is lib/games/cast.ts's
// to say; a pick carries no mode: it is the recording's own.
const slateId = z.string().regex(/^sl-[0-9]{1,4}$/);
const slateVoice = z.string().regex(/^r[0-9]{1,4}-v[0-9]{1,2}(-p[0-9])?$/);
export const castingInput = z.strictObject({ slug, roleId: id });
export const recordSlateInput = z.strictObject({ slug, roleId: id, slateId, mode: receiptModeSchema, token: z.string().min(1).max(400).optional() });
export const markVoiceInput = z.strictObject({ slug, roleId: id, slateId, voiceId: slateVoice, verdict: z.enum(["keep", "no"]).optional(), words: z.string().max(500).optional() });
export const pickSlateInput = z.strictObject({ slug, roleId: id, slateId, voiceId: slateVoice, heardAt: z.string().max(40).optional() });

/** The pick of a five-preview round. */
export const pickInput = z.strictObject({ roundJobId: z.string().min(1).max(300), candidateId: z.string().regex(/^voice-\d{1,2}$/), heardAt: z.string().max(40).optional(), mode: receiptModeSchema });

export type EditInput = z.input<typeof editInput>;
export type TakeInput = z.input<typeof takeInput>;
export type VariantInput = z.input<typeof variantInput>;
export type KeepInput = z.input<typeof keepInput>;
export type DropInput = z.input<typeof dropInput>;
export type SayInput = z.input<typeof sayInput>;
export type PickLookInput = z.input<typeof pickLookInput>;
export type ReadShellInput = z.input<typeof readShellInput>;
export type SaveTweakInput = z.input<typeof saveTweakInput>;
export type DropHudInput = z.input<typeof dropHudInput>;
export type AddTrackInput = z.input<typeof addTrackInput>;
export type DropTrackInput = z.input<typeof dropTrackInput>;
export type StageInput = z.input<typeof stageInput>;
export type HandBackInput = z.input<typeof handBackInput>;
export type GameInput = z.input<typeof gameInput>;
export type KeepWalkInput = z.input<typeof keepWalkInput>;
export type DropWalkInput = z.input<typeof dropWalkInput>;
/** The room's spelling of the rules input: the registry's own readonly types (lib/games/rules.ts), which the door reads. */
export type SetMechanicsInput = { readonly slug: string; readonly expectUpdatedAt?: string } & MechanicsChange;
export type ArtInput = z.input<typeof artInput>;
export type SampleInput = z.input<typeof sampleInput>;
export type OrnamentsInput = z.input<typeof ornamentsInput>;
export type LineInput = z.input<typeof lineInput>;
export type UncoveredInput = z.input<typeof uncoveredInput>;
export type ConfirmInput = z.input<typeof confirmInput>;
export type CastingInput = z.input<typeof castingInput>;
export type RecordSlateInput = z.input<typeof recordSlateInput>;
export type MarkVoiceInput = z.input<typeof markVoiceInput>;
export type PickSlateInput = z.input<typeof pickSlateInput>;
export type PickInput = z.input<typeof pickInput>;

/** What an owner act answers: the game's new stamp and how many findings the validator has on it now. */
export type ActDone = { readonly updatedAt: string; readonly findings: number };
/** A kept tweak answers the id of the HUD it was kept as (picked). */
export type TweakDone = ActDone & { readonly id: string };
/** An added track answers the id it plays under. */
export type TrackDone = ActDone & { readonly id: string };
