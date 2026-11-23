// THE PLAYER'S ONE PROPS TYPE (spark games S3 P0; the console direction won the S3 round): ./Player.tsx receives
// exactly this from ./PlayerHost.tsx. The state and the acts are ./usePlayer.ts's, the target is the room's
// (./devices/useTarget.ts); the game, the screens with their picture addresses, the roles with their faces, the takes
// (on each line) and the look are what the room already holds, cut for a player.
import type { Choice, Flag, FlagValue } from "@gt/domain/game";
import type { HudStyle } from "@gt/domain/gameLook";
import type { FlagState, Step, Walk } from "@gt/domain/gamePlay";

import type { RoomLook } from "../../_port/types.ts";
import type { Target } from "./devices/useTarget.ts";
import type { PlayScreen } from "./playView.ts";

export type PlayerGame = {
  readonly slug: string;
  readonly title: string;
  readonly side: "fixture" | "real";
  readonly start?: string;
  /** The declared flags, with their types, domains and initial values. */
  readonly flags: readonly Flag[];
  /** Beats on the longest path. */
  readonly longest: number;
  /** Where a picture whose bytes are not here was drawn: the owning device, or "not on this device". */
  readonly elsewhere: string;
  /** Present on a game another device owns, named. Playing it is allowed; nothing is written. */
  readonly owner?: string;
};

export type PlayerRole = {
  readonly id: string;
  readonly name: string;
  /** The role's sheet picture address at a grid width, when drawn and here. */
  readonly face?: string;
  /** Whether a voice is cast for it. */
  readonly cast: boolean;
};

export type PlayerVoice = {
  /** Takes play as their line comes up, and the next line follows a take's end. */
  readonly on: boolean;
  /** The line id sounding, or about to. */
  readonly playing: string | null;
  /** The player's own words for the last take that would not play, verbatim. */
  readonly failed: string | null;
  /** Lines whose take would not play on this device: they read as text from then on. */
  readonly unheard: ReadonlySet<string>;
};

export type PlayerState = {
  /** The screen the player was opened on. */
  readonly from: string;
  /** Whether a play-through from the start reaches `from`; false = it began there at the declared initial flags. */
  readonly reached: boolean;
  /** The shortest walk from the start to `from` (the start flags' origin); empty when not reached. */
  readonly origin: Walk;
  readonly walk: Walk;
  readonly here: Step;
  readonly screen: PlayScreen;
  /** The choices the screen offers under the flags on arrival. */
  readonly offered: readonly Choice[];
  /** Flags the last choice wrote. */
  readonly changed: ReadonlySet<string>;
  /** The subtitle showing: an index into screen.lines; equal to its length once every line has been shown. */
  readonly line: number;
  readonly linesDone: boolean;
  readonly voice: PlayerVoice;
  readonly drawerOpen: boolean;
};

export type PlayerActs = {
  /** Take an offered choice (gated through @gt/domain/gamePlay: a closed one is refused). */
  readonly choose: (choiceId: string) => void;
  /** One screen back, to the state before exactly. */
  readonly back: () => void;
  /** Back to step `at` of the walk. */
  readonly jump: (at: number) => void;
  /** Again from the screen it was opened on, with the shortest path's flags. */
  readonly restart: () => void;
  /** Again from the game's start screen. */
  readonly startOver: () => void;
  /** The next subtitle; past the last, the choices. */
  readonly next: () => void;
  readonly prev: () => void;
  /** Every line shown at once. */
  readonly skipLines: () => void;
  /** Change one flag on the screen in hand (the owner's what-if); the walk behind it stays. */
  readonly setFlag: (name: string, value: FlagValue) => void;
  /** Replace the flags on the screen in hand. */
  readonly setFlags: (flags: FlagState) => void;
  readonly toggleVoice: () => void;
  readonly playLine: (lineId: string) => void;
  readonly stopVoice: () => void;
  readonly toggleDrawer: () => void;
  /** Leave the player; the room selects the screen it was on. */
  readonly exit: () => void;
};

export type PlayerProps = {
  readonly game: PlayerGame;
  readonly screens: ReadonlyMap<string, PlayScreen>;
  readonly roles: ReadonlyMap<string, PlayerRole>;
  /** The HUD and art proposals with their picks and whose they are (`source`). */
  readonly look: RoomLook;
  /** The HUD the player draws in: the picked one, else the first proposed; absent when none is proposed. */
  readonly hud?: HudStyle;
  readonly player: PlayerState;
  readonly acts: PlayerActs;
  /** The device the play-through runs on, and whether its limits are drawn: the room's, shared with the Look monitor. */
  readonly target: Target;
};
