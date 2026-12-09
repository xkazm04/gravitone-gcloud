import type { Play } from "@gt/domain/gameRun";
import type { GameSave, Prefs, Profile } from "@gt/domain/gameSave";
import type { ShellPage } from "@gt/domain/gameShell";
import type { LineBeat } from "@gt/domain/gameStaging";

import type { Mixer } from "../audio/mixer.ts";
import type { PlayerGame } from "../game.ts";
import type { How, ScreenCues } from "../stage/cues.ts";
import type { Question } from "../words.ts";

// ONE MOMENT OF A PLAYER (spark game-engine WP-B2): what React draws, whole, and what a test reads.

export type Where = "play" | ShellPage;
export type Sound = Pick<Mixer, "music" | "sfx" | "voice" | "quiet" | "warm" | "unlock" | "setPrefs" | "state">;

export type PlayerState = {
  /** What was kept has been read, or could not be. */
  readonly ready: boolean;
  readonly game: PlayerGame;
  /** The page open is the last; the ones under it are where back leads. */
  readonly stack: readonly Where[];
  readonly play?: Play;
  /** A scene played again from the gallery: nothing of it is kept. */
  readonly replay: boolean;
  readonly how: How;
  /** One more for each arrival on a screen, and for each line or screen that comes up. */
  readonly arrived: number;
  readonly moved: number;
  readonly cues: ScreenCues;
  readonly beat?: LineBeat;
  /** The line up is whole; until then it is being revealed. */
  readonly full: boolean;
  readonly skipping: boolean;
  /** The words are hidden: the picture alone. */
  readonly bare: boolean;
  /** The seconds a timed choice gives, while one is up. */
  readonly timed?: number;
  readonly prefs: Prefs;
  readonly still: boolean;
  readonly profile: Profile;
  readonly saves: readonly GameSave[];
  readonly unread: readonly string[];
  readonly ask?: Question;
  /** What became of a loaded save whose story was edited. */
  readonly told?: readonly string[];
  /** The store's own words, or a save file's, when something could not be kept or read. */
  readonly trouble?: string;
  /** One more for each save of the player's own. */
  readonly kept: number;
};
