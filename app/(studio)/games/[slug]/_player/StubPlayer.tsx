"use client";

// THE STUB EVERY PLAYER VARIANT STARTS FROM (spark games S3 P0, throwaway: /prototype Phase 5 deletes it with the
// tab strip). A minimal working player over the one props type: the screen in the HUD in force (../_look/HudFrame),
// the subtitles line by line, the choices once the lines are done, an ending's card, and the owner's drawer beside it.
// Each variant replaces its import of this with its own direction.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { HudFrame, type HudChoice } from "../_look/HudFrame.tsx";
import { OwnerDrawer } from "./OwnerDrawer.tsx";
import { EndingBanner } from "./parts.tsx";
import type { PlayerProps } from "./types.ts";
import st from "./stub.module.css";

export function StubPlayer(props: PlayerProps) {
  const { game, roles, hud, player, acts } = props;
  const s = player.screen;
  const line = s.lines[player.line];
  const open = new Set(player.offered.map((c) => c.id));
  let n = 0;
  const choices: readonly HudChoice[] = player.linesDone && s.ending === undefined ? s.choices.map((c) => (open.has(c.id) ? { id: c.id, label: c.label, key: ++n } : { id: c.id, label: c.label, locked: true })) : [];
  const speaker = line === undefined ? undefined : line.narrator ? undefined : (roles.get(line.roleId)?.name ?? line.speaker);
  return (
    <div className={st.stub} data-drawer={player.drawerOpen ? "" : undefined}>
      <div className={st.stage}>
        <HudFrame
          hud={hud}
          picture={s.picture}
          alt={s.title}
          absent={s.drawn ? game.elsewhere : "not drawn"}
          speaker={speaker}
          text={line?.text}
          choices={choices}
          onChoose={acts.choose}
          onAdvance={acts.next}
          className={st.frame}
        />
        {player.linesDone && s.ending !== undefined && <EndingBanner ending={s.ending} onRestart={acts.restart} />}
        {player.linesDone && s.ending === undefined && s.choices.length === 0 && <span className={st.dead}>no choices and no ending</span>}
        <div className={st.bar}>
          <span className={st.where}>
            {s.id} · {s.title} · line {Math.min(player.line + 1, s.lines.length)} of {s.lines.length} · step {player.walk.length}
          </span>
          <Button label="back" size="sm" disabled={player.walk.length < 2} onPress={acts.back} />
          <Button label={`again from ${player.from}`} size="sm" onPress={acts.restart} />
          <Button label={player.voice.on ? "voice on" : "voice off"} size="sm" onPress={acts.toggleVoice} />
          <Button label="owner" size="sm" onPress={acts.toggleDrawer} />
        </div>
        {player.voice.failed !== null && <ErrorLine message={player.voice.failed} live />}
      </div>
      {player.drawerOpen && <OwnerDrawer {...props} />}
    </div>
  );
}
