"use client";

// THE PLAYER - CONSOLE (spark games S3; the owner's pick of the round's three directions). The game as a shipped
// product on real hardware: the play-through runs inside a target - a TV across the room on a pad (the choices on
// A B X Y), a phone in portrait under a thumb (the HUD re-flowed, choices as tap targets in reach), a desktop window
// under a mouse - and the HUD is judged by how it survives there: the target's safe limits laid over it, and its type
// sizes read off on the spec plate. The target is the room's, so the Look department's monitor stands on the same
// one. The owner's tools stay in a service hatch, shut until asked (D).
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { DeviceShell } from "@gt/ui/components/device/DeviceShell.tsx";
import { DeviceSwitch } from "@gt/ui/components/device/DeviceSwitch.tsx";
import { Readout } from "@gt/ui/components/device/Readout.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import { DeviceScreen } from "./devices/DeviceScreen.tsx";
import { readoutOf } from "./devices/target.ts";
import { feedOf } from "./feed.ts";
import { EndingBanner } from "./parts.tsx";
import { ServicePanel } from "./ServicePanel.tsx";
import type { PlayerProps } from "./types.ts";
import c from "./player.module.css";

export function Player(props: PlayerProps) {
  const { game, look, hud, player, acts, target } = props;
  const { device, safe } = target;
  const s = player.screen;
  const feed = feedOf(props);
  const ended = player.linesDone && s.ending !== undefined;
  return (
    <div className={c.console} data-owner={player.drawerOpen ? "" : undefined}>
      <div className={c.bench}>
        <div className={c.rail}>
          <DeviceSwitch device={device} onDevice={target.setDevice} safe={safe} onSafe={target.setSafe} />
          <span className={c.where}>
            <b>{s.id}</b> {s.title}
          </span>
          {!player.reached && <Chip label={`not reached from ${game.start ?? "the start"}`} tone="amber" casing="lower" />}
          {player.linesDone && s.ending === undefined && s.choices.length === 0 && <Chip label="no choices and no ending" tone="rose" casing="lower" />}
          <span className={c.owner}>
            <Toggle label="owner" on={player.drawerOpen} onToggle={() => acts.toggleDrawer()} shortcut={{ mode: "gameplay", verb: "drawer" }} controls="console-service" />
          </span>
        </div>
        <div className={c.stand}>
          <DeviceShell device={device} title={game.title}>
            <DeviceScreen
              device={device}
              safe={safe}
              feed={{
                hud,
                picture: s.picture,
                alt: s.title,
                absent: s.drawn ? game.elsewhere : "not drawn",
                ...feed,
                onChoose: acts.choose,
                onAdvance: acts.next,
                over: ended && s.ending !== undefined ? <EndingBanner ending={s.ending} onRestart={acts.startOver} /> : undefined,
              }}
            />
          </DeviceShell>
        </div>
        <Readout
          device={device}
          {...readoutOf(device, hud)}
          trail={
            <>
              <span>{hud?.name ?? "studio type"}</span>
              {look.source === "fixture" && hud !== undefined && <SourceTag kind="fixture" />}
              <span>
                line {Math.min(player.line + 1, s.lines.length)}/{s.lines.length} · step {player.walk.length}
              </span>
              {!player.voice.on && <span className={c.mute}>voice off</span>}
            </>
          }
        />
        {player.voice.failed !== null && <ErrorLine message={player.voice.failed} live />}
      </div>
      {player.drawerOpen && <ServicePanel {...props} />}
    </div>
  );
}
