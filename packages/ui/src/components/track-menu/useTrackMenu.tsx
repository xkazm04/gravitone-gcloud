"use client";

// THE SEAM A TRACK LIST SPREADS ON ITS TRACKS (spark audio-compose-unify WP3b). One menu per list, not one per card:
// `bind(label, items)` answers the two handlers a track element takes (a right press, and the ContextMenu key or
// Shift+F10 while it has focus), and `menu` is the one open TrackMenu, rendered once by the list. A hook rather than
// a wrapper component because the Arrange card and the Rubric card are already focusable articles with their own
// keys and drag; spreading two handlers adds the menu without a second focus stop around them.
//
// A right press focuses the track first, so the layer's captured opener - where focus returns on close - is the
// track itself, whatever had focus before the press.
import { useCallback, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

import { opensMenu, type TrackMenuItem } from "./menu.ts";
import { TrackMenu } from "./TrackMenu.tsx";

export type TrackMenuBind = {
  readonly onContextMenu: (e: MouseEvent<HTMLElement>) => void;
  readonly onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
};

type Open = { readonly label: string; readonly items: readonly TrackMenuItem[]; readonly at: { readonly x: number; readonly y: number } };

export function useTrackMenu(): { readonly bind: (label: string, items: () => readonly TrackMenuItem[]) => TrackMenuBind; readonly menu: ReactNode } {
  const [open, setOpen] = useState<Open | null>(null);
  const bind = useCallback(
    (label: string, items: () => readonly TrackMenuItem[]): TrackMenuBind => ({
      onContextMenu: (e) => {
        // A press inside a control of the card (a play mark, a field) keeps the browser's own menu.
        if (e.target instanceof HTMLElement && e.target !== e.currentTarget && e.target.closest("input, textarea, select, a[href]") !== null) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
        setOpen({ label, items: items(), at: { x: e.clientX, y: e.clientY } });
      },
      onKeyDown: (e) => {
        if (e.target !== e.currentTarget || !opensMenu(e)) return;
        e.preventDefault();
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        setOpen({ label, items: items(), at: { x: r.left + r.width / 2, y: r.top + Math.min(r.height, 40) } });
      },
    }),
    [],
  );
  const menu = open === null ? null : <TrackMenu label={open.label} items={open.items} at={open.at} onClose={() => setOpen(null)} />;
  return { bind, menu };
}
