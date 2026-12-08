"use client";

// The menus' previews behind a client-side lazy boundary, as the player's is (../../_player/LazyPlayer.tsx): they are drawn
// with @gt/player, which the room's first load does not carry, and only in a browser (a shadow root).
import dynamic from "next/dynamic";

import type { MenuMonitorProps } from "./MenuMonitor.tsx";
import type { MenuStillProps } from "./MenuStill.tsx";
import type { Sheet } from "./useMenus.ts";
import m from "./menus.module.css";

const Still = dynamic(() => import("./MenuStill.tsx").then((x) => x.MenuStill), { ssr: false });
const Monitor = dynamic(() => import("./MenuMonitor.tsx").then((x) => x.MenuMonitor), { ssr: false, loading: () => <section className={m.waiting} aria-label="Monitor" aria-busy="true" /> });

/** A preview in its frame. Nothing is drawn before its stylesheet is here: without it the page would be another one's. */
export function MenuFrame({ sheet, device, ...p }: Omit<MenuStillProps, "sheet"> & { readonly sheet: Sheet | undefined }) {
  return (
    <span className={m.frame} data-device={device}>
      {sheet !== undefined && sheet.failed === undefined && <Still {...p} device={device} sheet={sheet} />}
      {sheet?.failed !== undefined && <span className={m.unread}>not read</span>}
    </span>
  );
}

export const LazyMenuMonitor = (p: MenuMonitorProps) => <Monitor {...p} />;

// The bank, its pages and the comparison open by a press, as the stills in them do: no page's first load carries them.
export const LazyMenuBank = dynamic(() => import("./MenuBank.tsx").then((x) => x.MenuBank), { ssr: false });
export const LazyMenuPages = dynamic(() => import("./MenuPages.tsx").then((x) => x.MenuPages), { ssr: false });
export const LazyMenuCompare = dynamic(() => import("./MenuCompare.tsx").then((x) => x.MenuCompare), { ssr: false });
