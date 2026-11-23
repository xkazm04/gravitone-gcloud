"use client";

// THE THREE CHANNELS SIDE BY SIDE (spark games S3, the console desk's third level): each HUD - tweaked where the owner
// tweaked it - over the same screen on the same target, its line and its choices, and under them every parameter in
// a row, a row whose channels disagree lit. Arming from here is the same pick as on the strip. A dialog on the layer
// stack: Escape or the close returns focus to the compare control.
import { useRef } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { DEVICES, type DeviceId } from "@gt/ui/components/device/devices.ts";
import { useLayer } from "@gt/ui/layers/useLayer";

import type { HudStyle } from "@gt/domain/gameLook";

import { hudFamily } from "../../_fonts/family.ts";
import { DeviceScreen, type ScreenFeed } from "../_player/devices/DeviceScreen.tsx";
import { COLORS, PARAMS, shown } from "./params.ts";
import c from "./compare.module.css";

export type CompareSheetProps = {
  readonly channels: readonly { readonly hud: HudStyle; readonly style: HudStyle; readonly tweaked: boolean }[];
  readonly armed: string | null;
  readonly device: DeviceId;
  /** The screen in hand, its line and its choices, without a HUD. */
  readonly line: Omit<ScreenFeed, "hud">;
  readonly choices: Omit<ScreenFeed, "hud">;
  readonly where: string;
  readonly onArm: (id: string) => void;
  /** A read-only game: the arms are off. */
  readonly disabled?: boolean;
  readonly onClose: () => void;
};

export function CompareSheet({ channels, armed, device, line, choices, where, onArm, disabled = false, onClose }: CompareSheetProps) {
  const panel = useRef<HTMLDivElement | null>(null);
  useLayer(true, { kind: "dialog", panelRef: panel, onClose: () => onClose() });
  const differs = (vals: readonly string[]): boolean => new Set(vals).size > 1;
  return (
    <div className={c.scrim}>
      <div ref={panel} className={c.sheet} role="dialog" aria-modal="true" aria-label="Compare HUD styles" tabIndex={-1}>
        <header className={c.head}>
          <b className={c.title}>compare</b>
          <span className={c.where}>
            {where} · {DEVICES[device].name}
          </span>
          <span className={c.close}>
            <Button label="close" size="sm" onPress={onClose} />
          </span>
        </header>
        <div className={c.cols} data-device={device}>
          {channels.map((ch, i) => (
            <section key={ch.hud.id} className={c.col} data-armed={armed === ch.hud.id ? "" : undefined} aria-label={ch.hud.name}>
              <span className={c.colHead}>
                <b>{i + 1}</b>
                <span style={{ fontFamily: hudFamily(ch.style.fonts.display) }}>{ch.hud.name}</span>
                {ch.tweaked && <i className={c.session}>session</i>}
              </span>
              <div className={c.pair}>
                <div className={c.screen}>
                  <DeviceScreen device={device} safe={false} width={640} feed={{ ...line, hud: ch.style }} />
                </div>
                <div className={c.screen}>
                  <DeviceScreen device={device} safe={false} width={640} feed={{ ...choices, hud: ch.style }} />
                </div>
              </div>
              <Button label={armed === ch.hud.id ? "armed" : "arm"} size="sm" tone="cyan" solid={armed === ch.hud.id} disabled={disabled} onPress={() => onArm(ch.hud.id)} />
            </section>
          ))}
        </div>
        <table className={c.matrix}>
          <tbody>
            {PARAMS.map((p) => {
              const vals = channels.map((ch) => shown(p, ch.style));
              return (
                <tr key={p.id} data-differs={differs(vals) ? "" : undefined}>
                  <th scope="row">
                    {p.group} · {p.label}
                  </th>
                  {channels.map((ch, i) => (
                    <td key={ch.hud.id} style={p.kind === "step" && p.face === true ? { fontFamily: hudFamily(p.get(ch.style) as HudStyle["fonts"]["display"]) } : undefined}>
                      {vals[i]}
                    </td>
                  ))}
                </tr>
              );
            })}
            {COLORS.map((k) => {
              const vals = channels.map((ch) => ch.style.colors[k.key]);
              return (
                <tr key={k.key} data-differs={differs(vals) ? "" : undefined}>
                  <th scope="row">colour · {k.label}</th>
                  {channels.map((ch, i) => (
                    <td key={ch.hud.id}>
                      <i className={c.dot} style={{ background: vals[i] }} aria-hidden="true" />
                      {vals[i]}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
