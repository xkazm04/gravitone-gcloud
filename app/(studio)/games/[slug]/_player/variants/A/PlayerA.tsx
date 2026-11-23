"use client";

// PLAYER VARIANT A - CINEMA (spark games S3, /prototype). The game as film: the screen is a letterboxed frame on a
// black house, the subtitle sits in the lower band line by line with its speaker, the choices arrive as a lower-third
// title card after the last line, an ending is an end card, and a new screen is a cut. All of it in the HUD in force
// (./Letterbox.tsx over ../../../_look/hud.ts). Under the frame, the projector's counter (./Transport.tsx); under that,
// only when asked, the edit bay with the owner's reel and flags (./EditBay.tsx). Esc is the host's: back to the room.
//
// Different from the stub: the stub laid the HUD over a full 16:9 picture with a toolbar; here the picture is cropped
// to scope so the words have bands of their own, the frame never shares its width with the owner's tools, and the
// owner's tools take the timeline's place under the monitor rather than a column beside it.
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { PlayerProps } from "../../types.ts";
import { cardChoices } from "./cards.ts";
import { EditBay } from "./EditBay.tsx";
import { EndCard } from "./EndCard.tsx";
import { Letterbox } from "./Letterbox.tsx";
import { Transport } from "./Transport.tsx";
import c from "./player.module.css";

export function PlayerA(props: PlayerProps) {
  const { game, roles, hud, player, acts } = props;
  const s = player.screen;
  const line = player.linesDone ? undefined : s.lines[player.line];
  const speaker = line === undefined || line.narrator ? undefined : (roles.get(line.roleId)?.name ?? line.speaker);
  const choices = player.linesDone && s.ending === undefined ? cardChoices(s.choices, player.here.flags, player.drawerOpen) : undefined;
  const ended = player.linesDone && s.ending !== undefined;
  return (
    <div className={c.player} data-bay={player.drawerOpen ? "" : undefined}>
      <div className={c.house}>
        <div className={c.column}>
          <Letterbox
            hud={hud}
            picture={s.picture}
            alt={s.title}
            absent={s.drawn ? game.elsewhere : "not drawn"}
            cut={s.id}
            place={s.place}
            speaker={speaker}
            text={line?.text}
            lineKey={line?.id}
            choices={choices}
            onChoose={acts.choose}
            onAdvance={acts.next}
            over={ended && s.ending !== undefined ? <EndCard ending={s.ending} from={player.from} start={game.start} onRestart={acts.restart} onStartOver={acts.startOver} /> : undefined}
            className={c.screen}
          />
          <Transport player={player} acts={acts} />
          {player.voice.failed !== null && <ErrorLine message={player.voice.failed} live />}
        </div>
      </div>
      {player.drawerOpen && <EditBay {...props} />}
    </div>
  );
}
