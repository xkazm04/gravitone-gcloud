// THE OWNER'S ACTS AS THE ROOM HOLDS THEM (spark games S2 WP6a): the Server Actions of ../_actions, handed to the room
// by its page as props (the room never imports them by value), and the room's spelling of a receipt's figures.
import type { GameSay } from "@gt/domain/game.schema";
import type { ShellStyle } from "@gt/domain/gameLook";
import type { SlateMark } from "@gt/domain/voiceSlate";

import type { SlatePick } from "../../../../../lib/games/cast.ts";
import type { GameCasting } from "../../../../../lib/games/castRead.ts";
import type { GameAsk, GameConfirmed } from "../../../../../lib/games/jobs.ts";
import type { SlateLaunch } from "../../../../../lib/producers/voiceSlateRound.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { ActDone, ArtInput, CastingInput, ConfirmInput, OrnamentsInput, SampleInput, DropHudInput, DropInput, EditInput, KeepInput, LineInput, MarkVoiceInput, PickInput, PickLookInput, PickSlateInput, ReadShellInput, RecordSlateInput, SaveTweakInput, SayInput, TakeInput, TweakDone, UncoveredInput, VariantInput } from "../_actions/inputs.ts";

type Act<I, T> = (input: I) => Promise<ActionResult<T>>;

export type RoomActs = {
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
};

export type { GameAsk, GameConfirmed };

/** A take's address on the blob route. A take carries no mime: the vendor's are mp3, a dry stand-in a wav, and the
 *  audio element reads either by its bytes. */
export const takeUrl = (sha: string): string => `/api/blob/${sha}?type=${encodeURIComponent("audio/mpeg")}`;
