"use client";

// THE SEAM A LIST OR A STAGE SPREADS ON ITS THINGS (spark games S3 P0; born as useTrackMenu, spark audio-compose-unify
// WP3b). One menu per surface, not one per element: `bind(label, items)` answers the two handlers an element takes (a
// right press, and the ContextMenu key or Shift+F10 while it has focus), `open` is the same menu for a surface that
// delegates the press from a container (the games stage, whose cards are many and memoised), and `menu` is the one
// open ContextMenu, rendered once by the surface. A hook rather than a wrapper because the elements are already
// focusable with their own keys and drag; two handlers add the menu without a second focus stop around them.
//
// A right press focuses the element first, so the layer's captured opener - where focus returns on close - is the
// element itself, whatever had focus before the press.
import { useCallback, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

import { ContextMenu } from "./ContextMenu.tsx";
import { opensMenu, type MenuItem } from "./menu.ts";

export type ContextMenuBind = {
  readonly onContextMenu: (e: MouseEvent<HTMLElement>) => void;
  readonly onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
};

export type MenuPoint = { readonly x: number; readonly y: number };

type Shown = { readonly label: string; readonly items: readonly MenuItem[]; readonly at: MenuPoint };

/** A press inside a control of the element (a play mark, a field, a link) keeps the browser's own menu. */
export const ownMenu = (target: EventTarget, current: Element): boolean => target instanceof HTMLElement && target !== current && target.closest("input, textarea, select, a[href]") !== null;

/** Where the keyboard opens a menu on an element: under its middle, near its top. */
export function keyPoint(el: Element): MenuPoint {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + Math.min(r.height, 40) };
}

export function useContextMenu(role?: string): {
  readonly bind: (label: string, items: () => readonly MenuItem[]) => ContextMenuBind;
  readonly open: (label: string, items: readonly MenuItem[], at: MenuPoint) => void;
  readonly menu: ReactNode;
} {
  const [shown, setShown] = useState<Shown | null>(null);
  const open = useCallback((label: string, items: readonly MenuItem[], at: MenuPoint): void => setShown({ label, items, at }), []);
  const bind = useCallback(
    (label: string, items: () => readonly MenuItem[]): ContextMenuBind => ({
      onContextMenu: (e) => {
        if (ownMenu(e.target, e.currentTarget)) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
        setShown({ label, items: items(), at: { x: e.clientX, y: e.clientY } });
      },
      onKeyDown: (e) => {
        if (e.target !== e.currentTarget || !opensMenu(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setShown({ label, items: items(), at: keyPoint(e.currentTarget) });
      },
    }),
    [],
  );
  const menu = shown === null ? null : <ContextMenu label={shown.label} items={shown.items} at={shown.at} onClose={() => setShown(null)} {...(role === undefined ? {} : { role })} />;
  return { bind, open, menu };
}
