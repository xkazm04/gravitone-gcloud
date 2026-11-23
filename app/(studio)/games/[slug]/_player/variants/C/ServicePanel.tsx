"use client";

// THE SERVICE HATCH (console direction): the owner's side of the player, shut until asked (key D or the owner toggle) -
// the transport (back, again from the screen it was opened on, over from the start, the voice), the road walked as
// pictures to jump back along, the screen's script with its takes, and the flags on the screen in hand, editable.
// The path, the flags and the script are the shared parts (../../OwnerDrawer, ../../parts), mounted in this rack.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import { FlagPanel, PathStrip } from "../../OwnerDrawer.tsx";
import { Lines } from "../../parts.tsx";
import type { PlayerProps } from "../../types.ts";
import s from "./service.module.css";

export function ServicePanel({ game, screens, player, acts }: Pick<PlayerProps, "game" | "screens" | "player" | "acts">) {
  const sc = player.screen;
  return (
    <aside id="console-service" className={s.hatch} aria-label="Owner">
      <div className={s.transport}>
        <Button label="back" size="sm" disabled={player.walk.length < 2} onPress={acts.back} />
        <Button label={`again from ${player.from}`} size="sm" onPress={acts.restart} />
        <Button label={`over from ${game.start ?? "the start"}`} size="sm" onPress={acts.startOver} />
        <Toggle label="voice" on={player.voice.on} onToggle={() => acts.toggleVoice()} />
      </div>
      <section className={s.bay} aria-label="Path walked">
        <CapsHeading text="path" tally={{ value: player.walk.length, label: "steps" }} />
        <PathStrip label="Path walked" walk={player.walk} screens={screens} elsewhere={game.elsewhere} onJump={acts.jump} />
        {player.reached ? (
          <span className={s.origin}>
            flags from the shortest path to {player.from} · {player.origin.length - 1} {player.origin.length === 2 ? "choice" : "choices"}
          </span>
        ) : (
          <span className={s.origin} data-unreached="">
            no play-through from {game.start ?? "the start"} reaches {player.from} · initial flags
          </span>
        )}
      </section>
      <section className={s.bay} aria-label="Script">
        <CapsHeading text={`${sc.id} · script`} tally={{ value: Math.min(player.line + 1, sc.lines.length), of: sc.lines.length, label: "line" }} />
        <Lines lines={sc.lines} playing={player.voice.playing} onPlay={acts.playLine} unheard={player.voice.unheard} />
      </section>
      {game.flags.length > 0 && <FlagPanel flags={game.flags} state={player.here.flags} changed={player.changed} onSet={acts.setFlag} />}
    </aside>
  );
}
