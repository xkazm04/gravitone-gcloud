"use client";

// THREE MENUS SIDE BY SIDE (spark game-engine WP-B3): a round on one page and one target, the page turned for all three at once,
// and the arm under each. The round is the one on the monitor; with more than one held, the rounds are walked too. A dialog on
// the layer stack, as the HUDs' (../CompareSheet.tsx).
import { useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { DEVICES, type DeviceId } from "@gt/ui/components/device/devices.ts";
import { Stepper } from "@gt/ui/components/seg/Stepper.tsx";
import { useLayer } from "@gt/ui/layers/useLayer";

import type { HudStyle } from "@gt/domain/gameLook";
import { SHELL_PAGES } from "@gt/domain/gameShell";

import { MenuFrame } from "./lazy.tsx";
import { roundsOf, type MenuSource } from "./source.ts";
import type { Menus } from "./useMenus.ts";
import c from "../compare.module.css";
import m from "./menus.module.css";

export type MenuCompareProps = {
  readonly menus: Menus;
  readonly source: MenuSource;
  readonly hud: HudStyle | undefined;
  readonly device: DeviceId;
  readonly disabled: boolean;
  readonly onPick: (id: string | null) => void;
  readonly onClose: () => void;
};

export function MenuCompare({ menus, source, hud, device, disabled, onPick, onClose }: MenuCompareProps) {
  const panel = useRef<HTMLDivElement | null>(null);
  useLayer(true, { kind: "dialog", panelRef: panel, onClose: () => onClose() });
  const { page, setPage } = menus;
  const rounds = roundsOf(menus.all);
  const [k, setK] = useState(() => Math.max(0, menus.onAir.id === null ? rounds.length - 1 : rounds.findIndex((r) => r.menus.some((x) => x.id === menus.onAir.id))));
  const round = rounds[Math.min(k, rounds.length - 1)];
  const walk = (by: number): void => setPage(SHELL_PAGES[(SHELL_PAGES.indexOf(page) + by + SHELL_PAGES.length) % SHELL_PAGES.length] ?? "title");
  return (
    <div className={c.scrim}>
      <div ref={panel} className={`${c.sheet} ${m.sheet}`} role="dialog" aria-modal="true" aria-label="Compare menus" tabIndex={-1}>
        <header className={c.head}>
          <b className={c.title}>compare</b>
          <Stepper label="Page" size="md" valueText={page} onPrev={() => walk(-1)} onNext={() => walk(1)}>
            {page} <b>{SHELL_PAGES.indexOf(page) + 1}</b>/{SHELL_PAGES.length}
          </Stepper>
          {rounds.length > 1 && (
            <Stepper label="Round" size="md" valueText={`round ${round?.round ?? ""}`} onPrev={() => setK((k - 1 + rounds.length) % rounds.length)} onNext={() => setK((k + 1) % rounds.length)}>
              round <b>{round?.round}</b>/{rounds.at(-1)?.round}
            </Stepper>
          )}
          <span className={c.where}>{DEVICES[device].name}</span>
          <span className={c.close}>
            <Button label="close" size="sm" onPress={onClose} />
          </span>
        </header>
        <div className={c.cols}>
          {round?.menus.map((x) => {
            const armed = menus.picked === x.id;
            const failed = menus.sheetOf(x)?.failed;
            return (
              <section key={x.id} className={c.col} data-armed={armed ? "" : undefined} aria-label={x.name}>
                <span className={c.colHead}>
                  <b>{x.n}</b>
                  <span>{x.name}</span>
                </span>
                <div className={m.side} data-device={device} role="img" aria-label={`${x.name}, ${page} page`}>
                  <MenuFrame source={source} page={page} device={device} hud={hud} sheet={menus.sheetOf(x)} width={640} />
                </div>
                <p className={m.whole}>{failed ?? x.idea}</p>
                <Button label={armed ? "armed" : "arm"} size="sm" tone="cyan" solid={armed} disabled={disabled} onPress={() => onPick(armed ? null : x.id)} />
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
