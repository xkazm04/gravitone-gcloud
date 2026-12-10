import type { Ending } from "@gt/domain/game";
import type { HudStyle } from "@gt/domain/gameLook";
import type { Prefs } from "@gt/domain/gameSave";
import type { ReactNode } from "react";

import type { Device, Form } from "../shell/skin.ts";
import type { OpenChoice } from "../state/moves.ts";

// WHAT THE PLAYER HANDS WHOEVER DRAWS THE STORY (spark game-engine WP-B2). The HUD's drawing and its faces are the studio's today
// (the Look department previews with the same stylesheet), so the frame comes in as a render prop: it places the stage, the
// panel with the line or the choices, and the ending. Every button in it is steered and pressed by the player.

export type FrameView<H extends HudStyle = HudStyle> = {
  /** The HUD at the player's text size and contrast. */
  readonly hud?: H;
  /** The same two as asked for, for a frame that draws a game with no HUD in type of its own. */
  readonly asked: Pick<Prefs, "textSize" | "contrast">;
  readonly device: Device;
  readonly form: Form;
  /** The picture, moving: put it where the picture goes. */
  readonly stage: ReactNode;
  /** The screen has a picture whose bytes can be asked for. */
  readonly pictured: boolean;
  readonly screenId: string;
  readonly title: string;
  readonly speaker?: string;
  /** The line up, coming up letter by letter; its whole text beside it. */
  readonly line?: ReactNode;
  readonly text?: string;
  readonly full: boolean;
  /** The speaker's framed portrait in the line's pose. */
  readonly portrait?: string;
  readonly choices: readonly OpenChoice[];
  /** While the choices are up: the screen's last line, so the player sees what they answer. */
  readonly recall?: { readonly speaker?: string; readonly text: string };
  /** The last hand on the player was a keyboard: a choice's number key is worth showing. */
  readonly keyed: boolean;
  /** Seconds the choices stay up; `paused` stops the count where it is. */
  readonly timed?: number;
  readonly paused: boolean;
  readonly still: boolean;
  readonly ending?: Ending;
  /** Every line is read and there is no way on: a finding of the game's. */
  readonly stranded: boolean;
  readonly bare: boolean;
  readonly choose: (id: string) => void;
  readonly again: () => void;
  readonly toTitle: () => void;
};
export type PlayFrame<H extends HudStyle = HudStyle> = (v: FrameView<H>) => ReactNode;
