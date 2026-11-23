// THE TRACK MENU'S RULES (spark audio-compose-unify WP3b), pure: which key opens it on a focused track, where an
// arrow takes the active item, and the items every track list offers. The component (./TrackMenu.tsx) and the
// seam a surface spreads on its track (./useTrackMenu.tsx) read these; so does a surface that draws its own menu
// (the scout canvas, whose songs are painted, not elements), so Edit and Delete are one list everywhere.

import type { Tone } from "../chip/tone.ts";

export type TrackMenuItem = {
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

/** Master (spark audio-compose-unify S2): the master stage on the track's take, where a track has one. */
export const masterItem = (onMaster: () => void): TrackMenuItem => ({ id: "master", label: "Master", tone: "cyan", onSelect: onMaster });

/** The list a surface built, with Master before Delete (the destructive item stays last); appended when there is no
 *  Delete. A track with no take to master keeps its list. */
export function withMaster(items: readonly TrackMenuItem[], onMaster: (() => void) | undefined): readonly TrackMenuItem[] {
  if (onMaster === undefined || items.some((i) => i.id === "master")) return items;
  const at = items.findIndex((i) => i.id === "delete");
  return at < 0 ? [...items, masterItem(onMaster)] : [...items.slice(0, at), masterItem(onMaster), ...items.slice(at)];
}

/** The song's page on suno.com, in a new tab: first on a track that has one (the owner's 2026-11-23 ask). */
export const sunoItem = (url: string): TrackMenuItem => ({
  id: "suno",
  label: "Open in Suno",
  onSelect: () => {
    window.open(url, "_blank", "noopener,noreferrer");
  },
});

/** The list with "Open in Suno" first when the track has a page there; unchanged when it has none. */
export function withSuno(items: readonly TrackMenuItem[], url: string | null | undefined): readonly TrackMenuItem[] {
  if (url === null || url === undefined || url === "" || items.some((i) => i.id === "suno")) return items;
  return [sunoItem(url), ...items];
}

/** Edit, then Master when the track has a take to master, then Delete last, on every track list. */
export function trackItems(acts: { readonly onEdit: () => void; readonly onDelete: () => void; readonly onMaster?: () => void }): readonly TrackMenuItem[] {
  return withMaster(
    [
      { id: "edit", label: "Edit", onSelect: acts.onEdit },
      { id: "delete", label: "Delete", tone: "rose", onSelect: acts.onDelete },
    ],
    acts.onMaster,
  );
}
