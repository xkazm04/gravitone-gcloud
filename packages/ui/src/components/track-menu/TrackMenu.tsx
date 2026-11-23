"use client";

// THE TRACK MENU (spark audio-compose-unify WP3b) - what a right press, the ContextMenu key or Shift+F10 opens on a
// track in any list: Edit, Delete, and whatever a surface adds. Items are data (./menu.ts), so the scout canvas,
// whose songs are painted on a map rather than drawn as elements, renders the same list in its own place menu.
//
// A `popover` on the layer stack: it claims the keyboard (the list's arrows do not walk the board beneath), a press
// outside closes it, Escape reaches it as the stack's close, and focus goes back to the track it was opened on (the
// layer captures the opener; ./useTrackMenu.tsx focuses the track before opening on a pointer). The arrows walk the
// items and wrap; Home and End go to the ends; Tab closes, as a menu's does.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { useLayer } from "../../layers/useLayer.ts";
import { cx } from "../cx.ts";
import { placeMenu, stepItem, type TrackMenuItem } from "./menu.ts";
import s from "./TrackMenu.module.css";

export type { TrackMenuItem } from "./menu.ts";

export type TrackMenuProps = {
  /** The track the menu acts on: the menu's accessible name and its head. */
  readonly label: string;
  readonly items: readonly TrackMenuItem[];
  /** Viewport point (a pointer's client x / y, or the track's corner from the keyboard). */
  readonly at: { readonly x: number; readonly y: number };
  readonly onClose: () => void;
  /** A /kit specimen: drawn in flow, never on the stack. */
  readonly specimen?: boolean;
};

export function TrackMenu({ label, items, at, onClose, specimen = false }: TrackMenuProps) {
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
      data-role="track-menu"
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
