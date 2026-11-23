"use client";

// ONE FRAME OF THE GRADING REEL UNDER ONE HUD (variant A, CINEMA): the player's own film frame (../../../_player/
// variants/A/Letterbox.tsx) with the frame's slate content - a spoken line, the title card of choices, or an end
// card - so a HUD graded here is exactly the HUD played. Always inert (the caller's button holds it); `still` for the dailies,
// while the bench and the projection cut between frames.
import type { HudStyle } from "@gt/domain/gameLook";

import { EndCard } from "../../../_player/variants/A/EndCard.tsx";
import { Letterbox } from "../../../_player/variants/A/Letterbox.tsx";
import type { ReelFrame } from "./reel.ts";

export type ReelShotProps = {
  readonly frame: ReelFrame;
  readonly hud: HudStyle;
  readonly elsewhere: string;
  /** The screen in hand and the opening: what an end card offers to go back to. */
  readonly sel: string;
  readonly start?: string | undefined;
  readonly still?: boolean;
  readonly width?: number;
  readonly className?: string;
};

export function ReelShot({ frame, hud, elsewhere, sel, start, still = false, width, className }: ReelShotProps) {
  const s = frame.screen;
  return (
    <Letterbox
      hud={hud}
      picture={s.picture}
      alt=""
      absent={s.drawn ? elsewhere : "not drawn"}
      cut={s.id}
      place={s.place}
      speaker={frame.speaker}
      text={frame.line?.text}
      lineKey={frame.line?.id}
      choices={frame.choices}
      over={frame.ending === undefined ? undefined : <EndCard ending={frame.ending} from={sel} start={start} />}
      still={still}
      inert
      {...(width === undefined ? {} : { width })}
      className={className}
    />
  );
}
