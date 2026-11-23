"use client";

// THE SEAM A TRACK LIST SPREADS ON ITS TRACKS (spark audio-compose-unify WP3b): the generic context menu's seam
// (../context-menu/useContextMenu.tsx) under the `track-menu` role. `bind(label, items)` answers the two handlers a
// track element takes, and `menu` is the one open TrackMenu, rendered once by the list. The Arrange card and the
// Rubric card are focusable articles with their own keys and drag; two handlers add the menu without a second focus
// stop around them.
import type { ReactNode } from "react";

import { useContextMenu, type ContextMenuBind } from "../context-menu/useContextMenu.tsx";
import type { TrackMenuItem } from "./menu.ts";

export type TrackMenuBind = ContextMenuBind;

export function useTrackMenu(): { readonly bind: (label: string, items: () => readonly TrackMenuItem[]) => TrackMenuBind; readonly menu: ReactNode } {
  const { bind, menu } = useContextMenu("track-menu");
  return { bind, menu };
}
