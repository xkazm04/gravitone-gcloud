"use client";

// THE DESK'S MONITOR (console direction): the channel on the monitor, live and large, over a real screen of the game on
// a chosen target - the same hardware the player stands on (../../../_player/variants/C/devices), so a HUD judged here
// is the HUD played there. The screen walks with the room's own screen in hand (‹ › or the room's arrows); the line
// walks the screen's lines; `choices` shows the panel a player meets when the lines are done.
import { useState } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";

import type { HudStyle } from "@gt/domain/gameLook";

import { DeviceScreen } from "../../../_player/variants/C/devices/DeviceScreen.tsx";
import { DeviceShell } from "../../../_player/variants/C/devices/DeviceShell.tsx";
import { DeviceSwitch } from "../../../_player/variants/C/devices/DeviceSwitch.tsx";
import type { DeviceId } from "../../../_player/variants/C/devices/devices.ts";
import { Readout } from "../../../_player/variants/C/devices/Readout.tsx";
import type { LookProps } from "../../types.ts";
import { Walker } from "./controls.tsx";
import m from "./monitor.module.css";

export type Shown = "line" | "choices";

export type MonitorProps = Pick<LookProps, "game" | "screens" | "roles" | "sel" | "acts"> & {
  readonly n: number;
  readonly hud: HudStyle | undefined;
  readonly tweaked: boolean;
  readonly device: DeviceId;
  readonly onDevice: (d: DeviceId) => void;
  readonly shown: Shown;
  readonly onShown: (v: Shown) => void;
  /** The patched art style when it has no sample: the screens stay in the game's own look. */
  readonly undrawnArt?: string | undefined;
};

export function Monitor({ game, screens, roles, sel, acts, n, hud, tweaked, device, onDevice, shown, onShown, undrawnArt }: MonitorProps) {
  const [safe, setSafe] = useState(false);
  const [at, setAt] = useState({ sel, line: 0 });
  const line = at.sel === sel ? at.line : 0;
  const ids = [...screens.keys()];
  const i = ids.indexOf(sel);
  const s = screens.get(sel);
  const l = s?.lines[Math.min(line, Math.max(0, (s?.lines.length ?? 1) - 1))];
  const speaker = l === undefined || l.narrator ? undefined : (roles.get(l.roleId)?.name ?? l.speaker);
  let k = 0;
  const choices = shown === "choices" ? (s?.choices ?? []).map((c) => ({ id: c.id, label: c.label, key: ++k })) : [];
  const walkTo = (j: number): void => {
    const id = ids[(j + ids.length) % ids.length];
    if (id !== undefined) acts.select(id);
  };
  return (
    <section className={m.monitor} aria-label="Monitor">
      <header className={m.bar}>
        <span className={m.chan}>
          <b>{n}</b>
          {hud?.name ?? "studio type"}
        </span>
        {tweaked && <SourceTag kind="session" />}
        {undrawnArt !== undefined && <Chip label={`${undrawnArt} · not drawn`} tone="amber" casing="lower" />}
        <span className={m.right}>
          <Seg label="Panel" options={[{ value: "line", label: "line" }, { value: "choices", label: "choices" }]} value={shown} onChange={onShown} />
          <DeviceSwitch device={device} onDevice={onDevice} safe={safe} onSafe={setSafe} />
        </span>
      </header>
      <div className={m.stand}>
        {s === undefined ? null : (
          <DeviceShell device={device} title={game.title}>
            <DeviceScreen device={device} safe={safe} width={1280} feed={{ hud, picture: s.picture, alt: s.title, absent: s.drawn ? game.elsewhere : "not drawn", speaker: shown === "line" ? speaker : undefined, text: shown === "line" ? (l?.text ?? s.happens) : undefined, choices }} />
          </DeviceShell>
        )}
      </div>
      <footer className={m.foot}>
        <Walker label="Screen" onPrev={() => walkTo(i - 1)} onNext={() => walkTo(i + 1)}>
          <b>{sel}</b> {s?.title}
        </Walker>
        {shown === "line" && s !== undefined && s.lines.length > 1 && (
          <Walker label="Line" onPrev={() => setAt({ sel, line: (line - 1 + s.lines.length) % s.lines.length })} onNext={() => setAt({ sel, line: (line + 1) % s.lines.length })}>
            line <b>{line + 1}</b>/{s.lines.length}
          </Walker>
        )}
        <Readout device={device} hud={hud} />
      </footer>
    </section>
  );
}
