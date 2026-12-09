"use client";

// THE EIGHT PAGES OF THE MENUS ON THE MONITOR (spark game-engine WP-B3), in the rack where a HUD's controls stand: there is
// nothing to turn on a stylesheet by hand, and what the owner weighs is whether one idea holds on every page. Each is drawn
// on the room's target; a press puts it on the monitor.
import type { DeviceId } from "@gt/ui/components/device/devices.ts";

import type { HudStyle } from "@gt/domain/gameLook";
import { SHELL_PAGES } from "@gt/domain/gameShell";

import { MenuFrame } from "./lazy.tsx";
import type { MenuSource } from "./source.ts";
import type { Menus } from "./useMenus.ts";
import m from "./menus.module.css";

export function MenuPages({ menus, source, hud, device }: { readonly menus: Menus; readonly source: MenuSource; readonly hud: HudStyle | undefined; readonly device: DeviceId }) {
  const { onAir, page, setPage } = menus;
  return (
    <section className={m.rack} aria-label={`Channel ${onAir.n} pages`}>
      <header className={m.head}>
        <b className={m.n}>{onAir.n}</b>
        <b className={m.name}>{onAir.name}</b>
      </header>
      <p className={m.whole}>{onAir.idea}</p>
      <ol className={m.pages} data-device={device}>
        {SHELL_PAGES.map((p) => (
          <li key={p}>
            <button type="button" className={m.scope} aria-pressed={p === page} aria-label={`${p} page on the monitor`} onClick={() => setPage(p)}>
              <MenuFrame source={source} page={p} device={device} hud={hud} sheet={menus.sheetOf(onAir)} width={320} />
            </button>
            <span className={m.page}>{p}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
