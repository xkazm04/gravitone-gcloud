// THE TRACK MENU'S RULES (spark audio-compose-unify WP3b), pure: the items every track list offers - Edit, Master
// where a take can be mastered, Delete last - over the generic context menu's keys and placement. The component
// (./TrackMenu.tsx), the seam a list spreads on its tracks (./useTrackMenu.tsx) and a surface that draws its own menu
// (the scout canvas, whose songs are painted, not elements) read these, so Edit and Delete are one list everywhere.

import type { MenuItem } from "../context-menu/menu.ts";

// The keys, the walk and the place are every context menu's (../context-menu/menu.ts); re-exported so a track list
// reads its whole menu from one module.
export { opensMenu, placeMenu, stepItem } from "../context-menu/menu.ts";

/** A track's item is a context-menu item. */
export type TrackMenuItem = MenuItem;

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
