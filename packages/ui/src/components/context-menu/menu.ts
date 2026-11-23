// THE CONTEXT MENU'S RULES (spark games S3 P0, out of track-menu's WP3b rules), pure: which key opens a menu on a
// focused element, where an arrow takes the active item, and where the menu sits. The component (./ContextMenu.tsx),
// the seam a surface spreads on its elements (./useContextMenu.tsx) and a surface that paints its own menu (the scout
// canvas) read these. Items are data, so one list renders the same wherever it is drawn.

import type { Tone } from "../chip/tone.ts";

export type MenuItem = {
  readonly id: string;
  readonly label: string;
  readonly tone?: Tone;
  readonly onSelect: () => void;
};

/** The keyboard's own context-menu doors: the ContextMenu key, and Shift+F10. */
export function opensMenu(e: { readonly key: string; readonly shiftKey: boolean; readonly ctrlKey?: boolean; readonly altKey?: boolean; readonly metaKey?: boolean }): boolean {
  if (e.ctrlKey === true || e.altKey === true || e.metaKey === true) return false;
  return e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey);
}

/** Where a key moves the active item among `n`: the arrows wrap, Home and End go to the ends; null for any other key. */
export function stepItem(at: number, key: string, n: number): number | null {
  if (n <= 0) return null;
  if (key === "ArrowDown") return (at + 1 + n) % n;
  if (key === "ArrowUp") return (at - 1 + n) % n;
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  return null;
}

/** The menu's corner: at the pointer, pulled back inside the viewport by the menu's own size. */
export function placeMenu(at: { readonly x: number; readonly y: number }, size: { readonly w: number; readonly h: number }, view: { readonly w: number; readonly h: number }, inset = 8): { readonly left: number; readonly top: number } {
  const left = Math.max(inset, Math.min(at.x, view.w - size.w - inset));
  const top = Math.max(inset, Math.min(at.y, view.h - size.h - inset));
  return { left, top };
}
