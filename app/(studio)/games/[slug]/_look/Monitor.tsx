"use client";

// THE DESK'S MONITOR (spark games S3, the console direction): the channel on the monitor, live and large, over a real
// screen of the game on the room's target - the same hardware the player stands on (../_player/devices), so a HUD
// judged here is the HUD played there. The screen walks with the room's own screen in hand (‹ › or the room's
// arrows); the panel walks the screen as a player meets it - each line in turn, then its choices.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { DeviceShell } from "@gt/ui/components/device/DeviceShell.tsx";
import type { DeviceId } from "@gt/ui/components/device/devices.ts";
import { Stepper } from "@gt/ui/components/seg/Stepper.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";

import type { HudStyle } from "@gt/domain/gameLook";

import { DeviceScreen } from "../_player/devices/DeviceScreen.tsx";
import type { LookProps } from "./types.ts";
import m from "./monitor.module.css";

export type MonitorProps = Pick<LookProps, "game" | "screens" | "roles" | "sel" | "acts"> & {
  readonly n: number;
  readonly hud: HudStyle | undefined;
  readonly tweaked: boolean;
  readonly device: DeviceId;
  readonly safe: boolean;
  /** The proposals are the fixture universe's stand-ins, not the agent's. */
  readonly fixture: boolean;
  /** Open the three channels side by side on this screen and target. */
  readonly onCompare?: () => void;
  /** The patched art style when it has no sample: the screens stay in the game's own look. */
  readonly undrawnArt?: string | undefined;
  /** (WP-L4) A screen not drawn shows this art style's sample in its place, named on the bar. */
  readonly sampled?: string | undefined;
  /** (WP-L4) A screen with no picture is a flat ground in the HUD's colours, not the hatched plate. */
  readonly ground?: "plain" | undefined;
};

export function Monitor({ game, screens, roles, sel, acts, n, hud, tweaked, device, safe, fixture, onCompare, undrawnArt, sampled, ground }: MonitorProps) {
  const [at, setAt] = useState({ sel, step: 0 });
  const ids = [...screens.keys()];
  const i = ids.indexOf(sel);
  const s = screens.get(sel);
  const lines = s?.lines.length ?? 0;
  const steps = lines + ((s?.choices.length ?? 0) > 0 ? 1 : 0);
  const step = at.sel === sel ? Math.min(at.step, Math.max(0, steps - 1)) : 0;
  const onChoices = steps > 0 && step === lines;
  const l = onChoices ? undefined : s?.lines[step];
  const speaker = l === undefined || l.narrator ? undefined : (roles.get(l.roleId)?.name ?? l.speaker);
  let k = 0;
  const choices = onChoices ? (s?.choices ?? []).map((c) => ({ id: c.id, label: c.label, key: ++k })) : [];
  const turn = (by: number): void => setAt({ sel, step: (step + by + steps) % steps });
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
        {fixture && <SourceTag kind="fixture" />}
        {tweaked && <SourceTag kind="session" />}
        {undrawnArt !== undefined && <Chip label={`${undrawnArt} · not drawn`} tone="amber" casing="lower" />}
        {sampled !== undefined && s?.drawn === false && s.picture !== undefined && <Chip label={`${sampled} · sample`} tone="violet" casing="lower" />}
        <span className={m.right}>
          {onCompare !== undefined && <Button label="compare" size="sm" onPress={onCompare} />}
        </span>
      </header>
      <div className={m.stand}>
        {s === undefined ? null : (
          <DeviceShell device={device} title={game.title}>
            <DeviceScreen device={device} safe={safe} width={1280} feed={{ hud, picture: s.picture, alt: s.title, absent: s.drawn ? game.elsewhere : "not drawn", speaker, text: onChoices ? undefined : (l?.text ?? s.happens), choices, ground }} />
          </DeviceShell>
        )}
      </div>
      <footer className={m.foot}>
        <Stepper label="Screen" size="md" valueText={`${sel} ${s?.title ?? ""}`} onPrev={() => walkTo(i - 1)} onNext={() => walkTo(i + 1)}>
          <b>{sel}</b> {s?.title}
        </Stepper>
        {steps > 1 && (
          <Stepper label="Panel" size="md" valueText={onChoices ? "choices" : `line ${step + 1} of ${lines}`} onPrev={() => turn(-1)} onNext={() => turn(1)}>
            {onChoices ? "choices" : <>line <b>{step + 1}</b>/{lines}</>}
          </Stepper>
        )}
      </footer>
    </section>
  );
}
