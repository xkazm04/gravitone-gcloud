// THE OWNER'S ACTS AS THE ROOM HOLDS THEM (spark games S2 WP6a): the Server Actions of ../_actions, handed to the room
// by its page as props (the room never imports them by value), and the room's spelling of a receipt's figures.
import type { GameSay } from "@gt/domain/game.schema";
import type { ShellStyle } from "@gt/domain/gameLook";
import type { LiveRun } from "@gt/domain/gameWorld";
import type { SlateMark } from "@gt/domain/voiceSlate";

import type { SlatePick } from "../../../../../lib/games/cast.ts";
import type { GameCasting } from "../../../../../lib/games/castRead.ts";
import type { GameAsk, GameConfirmed } from "../../../../../lib/games/jobs.ts";
import type { SlateLaunch } from "../../../../../lib/producers/voiceSlateRound.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { LiveAnswer } from "../../../../../lib/games/live.ts";
import type { TrialReport } from "../../../../../lib/games/reports.ts";
import type { HeartFlagsInput, RoleHeartInput, WorldInput } from "../_actions/heartInputs.ts";
import type { LiveInput } from "../_actions/live.ts";
import type { PaintInput } from "../_actions/paint.ts";
import type { NextInput } from "../_actions/world.ts";
import type { PaintAnswer } from "../../../../../lib/games/paint.ts";
import type { NextScene } from "../../../../../lib/games/world.ts";
import type { DropPromiseInput, KeepPromiseInput } from "../_actions/promises.ts";
import type { SettleInput } from "../_actions/readings.ts";
import type { AuditionActs } from "./Audition.tsx";
import type { RevisionsActs } from "./Revisions.tsx";
import type { WaysActs } from "./waysActs.ts";
import type { PinActs } from "../_player/PinBar.tsx";
import type { GameChecked, KeptTake } from "../_actions/staging.ts";
import type { ActDone, AddTrackInput, ArtInput, CastingInput, ConfirmInput, OrnamentsInput, SampleInput, DropHudInput, DropInput, DropTrackInput, DropWalkInput, EditInput, GameInput, HandBackInput, KeepInput, KeepWalkInput, LineInput, MarkVoiceInput, PickInput, PickLookInput, PickSlateInput, ReadShellInput, RecordSlateInput, SaveTweakInput, SayInput, SetMechanicsInput, StageInput, TakeInput, TrackDone, TweakDone, UncoveredInput, VariantInput } from "../_actions/inputs.ts";

type Act<I, T> = (input: I) => Promise<ActionResult<T>>;

export type RoomActs = {
  /** Pin a fault in play (tiger C1). */
  readonly pin?: PinActs;
  /** Settle a search reading as written (tiger C3). */
  readonly settleReading: Act<SettleInput, readonly string[]>;
  /** Keep or drop a promise the agent proposed (tiger L1). */
  readonly keepPromise: Act<KeepPromiseInput, string>;
  readonly dropPromise: Act<DropPromiseInput, string>;
  /** The game's revisions, one in story words, and its revert (tiger C2). */
  readonly revisions: RevisionsActs["read"];
  readonly revisionDiff: RevisionsActs["diff"];
  readonly revertRevision: RevisionsActs["revert"];
  /** Audition a proposal, keep what was auditioned, and play a revision as a cut (tiger S1). */
  readonly audition?: AuditionActs["audition"];
  readonly keepAuditioned?: AuditionActs["keepAuditioned"];
  readonly revisionCut?: RevisionsActs["cut"];
  /** The owner's pen on a way (../_actions/ways.ts, tiger C4). */
  readonly ways: WaysActs;
  readonly editLine: Act<EditInput, ActDone>;
  readonly setActiveTake: Act<TakeInput, ActDone>;
  readonly pickVariant: Act<VariantInput, ActDone>;
  readonly keepBranch: Act<KeepInput, ActDone>;
  readonly dropBranch: Act<DropInput, ActDone>;
  readonly say: Act<SayInput, GameSay>;
  readonly pickHud: Act<PickLookInput, ActDone>;
  readonly pickArt: Act<PickLookInput, ActDone>;
  readonly pickShell: Act<PickLookInput, ActDone>;
  /** One of the game's menus with its stylesheet. */
  readonly readShell: Act<ReadShellInput, ShellStyle>;
  readonly saveTweak: Act<SaveTweakInput, TweakDone>;
  readonly dropHud: Act<DropHudInput, ActDone>;
  readonly askArt: Act<ArtInput, GameAsk>;
  readonly askArtSample: Act<SampleInput, GameAsk>;
  readonly askOrnaments: Act<OrnamentsInput, GameAsk>;
  readonly askLine: Act<LineInput, GameAsk>;
  readonly askUncovered: Act<UncoveredInput, GameAsk>;
  readonly confirm: Act<ConfirmInput, GameConfirmed>;
  /** One speaker's casting rounds whole. */
  readonly casting: Act<CastingInput, GameCasting>;
  readonly recordSlate: Act<RecordSlateInput, SlateLaunch>;
  readonly markVoice: Act<MarkVoiceInput, readonly SlateMark[]>;
  readonly pickSlate: Act<PickSlateInput, SlatePick>;
  /** The pick of a five-preview round. */
  readonly pickVoice: Act<PickInput, { readonly jobId: string }>;
  /** One staging field set (null = none of its own), which makes it the owner's; and handed back to the agent. */
  readonly stage: Act<StageInput, ActDone>;
  readonly handBack: Act<HandBackInput, ActDone>;
  readonly keptTakes: Act<GameInput, readonly KeptTake[]>;
  readonly addTrack: Act<AddTrackInput, TrackDone>;
  readonly dropTrack: Act<DropTrackInput, ActDone>;
  readonly keepWalk: Act<KeepWalkInput, TrackDone>;
  readonly dropWalk: Act<DropWalkInput, ActDone>;
  /** The state search over the game as it is written now. */
  readonly check: Act<GameInput, GameChecked>;
  /** The rules: the mechanics the game plays, whole or patched (../_actions/rules.ts). Absent until the page hands it over:
   *  the Rules desk then draws the rules with every control off. */
  readonly setMechanics: Act<SetMechanicsInput, ActDone>;
  /** A live screen's turn (mechanics `live`): the role's answer, or null when the choices should simply appear. */
  readonly live: Act<LiveInput, LiveAnswer | null>;
  /** The Heart desk's reads and writes (spark dating-sim WP-E; ../_actions/heart.ts, ./runs.ts). Absent: the desk draws
   *  what the game holds with every control off. */
  readonly heart?: HeartActs;
  /** The live world in play (spark dating-sim): the next scene written ahead and a live scene's late picture. Absent: a
   *  world game plays its written screens. */
  readonly play?: PlayActs;
};

/** The player's world seams over ../_actions/world.ts and ./paint.ts. */
export type PlayActs = {
  readonly world: Act<NextInput, NextScene | null>;
  readonly paint: Act<PaintInput, PaintAnswer>;
};

/** Her heart, the world, the hidden-value flags, the live runs and their keeping, the trial reports. */
export type HeartActs = {
  readonly roleHeart: Act<RoleHeartInput, ActDone>;
  readonly world: Act<WorldInput, ActDone>;
  readonly heartFlags: Act<HeartFlagsInput, ActDone>;
  readonly runs: Act<{ readonly slug: string }, readonly LiveRun[]>;
  readonly keepRun: Act<{ readonly slug: string; readonly runId: string }, { readonly screens: number }>;
  readonly trials: Act<{ readonly slug: string }, readonly TrialReport[]>;
};

export type { GameAsk, GameConfirmed };

/** A take's address on the blob route. A take carries no mime: the vendor's are mp3, a dry stand-in a wav, and the
 *  audio element reads either by its bytes. */
export const takeUrl = (sha: string): string => `/api/blob/${sha}?type=${encodeURIComponent("audio/mpeg")}`;
