"use client";

// THE TRACK MENU (spark audio-compose-unify WP3b) - what a right press, the ContextMenu key or Shift+F10 opens on a
// track in any list: Edit, Delete, and whatever a surface adds (./menu.ts). It is the generic context menu
// (../context-menu/ContextMenu.tsx) under the `track-menu` role; the layer, the keys and the look are that one's.
import { ContextMenu } from "../context-menu/ContextMenu.tsx";
import type { TrackMenuItem } from "./menu.ts";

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

export function TrackMenu(props: TrackMenuProps) {
  return <ContextMenu {...props} role="track-menu" />;
}
