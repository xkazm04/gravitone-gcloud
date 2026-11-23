"use client";

// THE CONTEXT MENU (spark games S3 P0; born as the track menu, spark audio-compose-unify WP3b) - what a right press,
// the ContextMenu key or Shift+F10 opens on a thing in any list or on any stage: its acts as items (./menu.ts). The
// track menu (../track-menu) is this with Edit and Delete; the games room's screen cards are this with Play from here.
//
// A `popover` on the layer stack: it claims the keyboard (the list's arrows do not walk the board beneath), a press
// outside closes it, Escape reaches it as the stack's close, and focus goes back to the element it was opened on (the
// layer captures the opener; ./useContextMenu.tsx focuses the element before opening on a pointer). The arrows walk
// the items and wrap; Home and End go to the ends; Tab closes, as a menu's does.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { useLayer } from "../../layers/useLayer.ts";
import { cx } from "../cx.ts";
import { placeMenu, stepItem, type MenuItem } from "./menu.ts";
import s from "./ContextMenu.module.css";

export type { MenuItem } from "./menu.ts";

export type ContextMenuProps = {
  /** The thing the menu acts on: the menu's accessible name and its head. */
  readonly label: string;
  readonly items: readonly MenuItem[];
  /** Viewport point (a pointer's client x / y, or the element's corner from the keyboard). */
  readonly at: { readonly x: number; readonly y: number };
  readonly onClose: () => void;
  /** A /kit specimen: drawn in flow, never on the stack. */
  readonly specimen?: boolean;
  /** The `data-role` a probe finds it by; `context-menu` unless a surface names its own. */
  readonly role?: string;
};

export function ContextMenu({ label, items, at, onClose, specimen = false, role = "context-menu" }: ContextMenuProps) {
  const panel = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: at.x, top: at.y });
  useLayer(!specimen, { kind: "popover", panelRef: panel, onClose: () => onClose() });
  useLayoutEffect(() => {
    const el = panel.current;
    if (el === null || specimen) return;
    setPos(placeMenu(at, { w: el.offsetWidth, h: el.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }));
  }, [at, specimen]);
  // After the layer has captured the opener: the first item takes focus.
  useEffect(() => {
    if (!specimen) panel.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus({ preventScroll: true });
  }, [specimen]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === "Tab") {
      e.preventDefault();
      onClose();
      return;
    }
    const all = [...(panel.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
    const here = all.findIndex((b) => b === document.activeElement);
    const to = stepItem(here < 0 ? -1 : here, e.key, all.length);
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    all[to]?.focus();
  };

  return (
    <div
      ref={panel}
      className={cx(s.menu, specimen && s.inline)}
      role="menu"
      aria-label={label}
      data-role={role}
      tabIndex={-1}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
      style={specimen ? undefined : { left: pos.left, top: pos.top }}
    >
      <span className={s.head} aria-hidden="true">
        {label}
      </span>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          role="menuitem"
          tabIndex={-1}
          data-item={it.id}
          className={cx(s.item, it.tone !== undefined && it.tone !== "neutral" && s[it.tone])}
          onClick={() => {
            onClose();
            it.onSelect();
          }}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
