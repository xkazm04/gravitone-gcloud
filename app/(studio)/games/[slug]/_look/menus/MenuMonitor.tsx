"use client";

// THE MENUS ON THE DESK'S MONITOR (spark game-engine WP-B3): one game's menus, large, on the room's target and in the game's HUD,
// as ../Monitor.tsx shows a HUD. The eight pages are walked at the foot, and beside them the item in hand: what a menu does
// as it is steered is most of what it is, so the page moves under the walker as it will under a pad.
import { useMemo, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { DeviceShell } from "@gt/ui/components/device/DeviceShell.tsx";
import type { DeviceId } from "@gt/ui/components/device/devices.ts";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Stepper } from "@gt/ui/components/seg/Stepper.tsx";

import type { HudStyle } from "@gt/domain/gameLook";
import { SHELL_PAGES } from "@gt/domain/gameShell";

import { Limits } from "../../_player/devices/DeviceScreen.tsx";
import { MenuStill, menuPage } from "./MenuStill.tsx";
import type { MenuSource } from "./source.ts";
import type { Menus } from "./useMenus.ts";
import c from "../monitor.module.css";

const WIDTH = 1280;

export type MenuMonitorProps = {
  readonly title: string;
  readonly menus: Menus;
  readonly source: MenuSource;
  readonly hud: HudStyle | undefined;
  readonly device: DeviceId;
  readonly safe: boolean;
  readonly onCompare?: (() => void) | undefined;
};

const calm = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function MenuMonitor({ title, menus, source, hud, device, safe, onCompare }: MenuMonitorProps) {
  const { onAir, page, setPage } = menus;
  const sheet = menus.sheetOf(onAir);
  const [moving] = useState(() => !calm());
  const view = useMemo(() => menuPage(source, page, WIDTH), [source, page]);
  const [held, hold] = useState({ page, at: view.start });
  const n = view.items.length;
  const at = held.page === page ? Math.min(held.at, Math.max(0, n - 1)) : view.start;
  const item = view.items[at];
  const turn = (by: number): void => hold({ page, at: (at + by + n) % n });
  const walk = (by: number): void => setPage(SHELL_PAGES[(SHELL_PAGES.indexOf(page) + by + SHELL_PAGES.length) % SHELL_PAGES.length] ?? "title");
  return (
    <section className={c.monitor} aria-label="Monitor">
      <header className={c.bar}>
        <span className={c.chan}>
          <b>{onAir.n}</b>
          {onAir.name}
        </span>
        <span className={c.right}>{onCompare !== undefined && <Button label="compare" size="sm" onPress={onCompare} />}</span>
      </header>
      <div className={c.stand}>
        {sheet?.failed !== undefined ? (
          <ErrorLine message={sheet.failed} live />
        ) : (
          <DeviceShell device={device} title={title}>
            <div role="img" aria-label={`${onAir.name}, ${page} page${item === undefined ? "" : `, ${item.name} in hand`}`}>
              {sheet !== undefined && <MenuStill key={onAir.id ?? ""} source={source} page={page} device={device} hud={hud} sheet={sheet} at={at} width={WIDTH} moving={moving} />}
            </div>
            {safe && <Limits device={device} />}
          </DeviceShell>
        )}
      </div>
      <footer className={c.foot}>
        <Stepper label="Page" size="md" valueText={page} onPrev={() => walk(-1)} onNext={() => walk(1)}>
          {page} <b>{SHELL_PAGES.indexOf(page) + 1}</b>/{SHELL_PAGES.length}
        </Stepper>
        {n > 1 && (
          <Stepper label="In hand" size="md" valueText={item?.name ?? ""} onPrev={() => turn(-1)} onNext={() => turn(1)}>
            <b>{at + 1}</b>/{n} {item?.name}
          </Stepper>
        )}
      </footer>
    </section>
  );
}
