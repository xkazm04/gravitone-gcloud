"use client";

// DRAGGING A TRACK INTO THE TREES (the owner, 2026-11-23: "drag and drop from right sidebar to easily create new
// track or pass into tree/subtree", then "not in the main content between the tree levels itself"). A loose row on
// the match desk and a placed track's name are draggable (a song's root is not: it does not move); while one is held
// the outline shows where it can land:
//   a song row      -> under the song's root, as a version;
//   a track row     -> under that track; the row opens four zones (version, master, cover, remake) and the zone
//                      under the pointer is the how - anywhere else on the row is a version;
//   the new-tree bar -> a song of its own, the track its root;
//   the match desk  -> a placed track back to the loose pile.
// A placed track moves with its whole branch, so neither it nor anything under it is a target for itself.
// Native HTML drag and drop over one private type, so a file or a text dragged in from outside is never a drop.
// The pointer's path only: the desk's placer and "new tree" remain the keyboard's (and a touch screen's).
import { useState, type DragEvent } from "react";

import type { TrackHow, TrackKey } from "../view.ts";

export const DRAG_TYPE = "application/x-gt-track";

export type How = Exclude<TrackHow, "root">;
export const DROP_HOWS: readonly How[] = ["version", "master", "cover", "remake"];

/** Where a held track lands. */
export type DropTarget = { readonly kind: "under"; readonly song: string; readonly parent: TrackKey } | { readonly kind: "new" } | { readonly kind: "loose" };

export type DropOver = { readonly id: string; readonly how: How | null } | null;

const carries = (e: DragEvent): boolean => e.dataTransfer.types.includes(DRAG_TYPE);

/** The desk's side: what a loose row spreads to be picked up. */
export function dragOf(key: TrackKey, onHold: (key: TrackKey | null) => void) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      // A row's grip sits inside a row that is itself a target: the drag is this track's alone.
      e.stopPropagation();
      e.dataTransfer.setData(DRAG_TYPE, key);
      e.dataTransfer.effectAllowed = "move";
      onHold(key);
    },
    onDragEnd: () => onHold(null),
  };
}

export type DropBind = {
  readonly onDragOver: (e: DragEvent) => void;
  readonly onDragLeave: (e: DragEvent) => void;
  readonly onDrop: (e: DragEvent) => void;
};

/** The outline's side: one hover at a time, and the handlers a target row (or zone) spreads. */
export function useDrop(onDrop: (key: TrackKey, target: DropTarget, how: How) => void) {
  const [over, setOver] = useState<DropOver>(null);
  const bind = (id: string, target: DropTarget, how: How | null = null): DropBind => ({
    onDragOver: (e: DragEvent) => {
      if (!carries(e)) return;
      e.preventDefault();
      // A zone inside a row answers first; the row under it must not take the hover back.
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      if (over?.id !== id || over.how !== how) setOver({ id, how });
    },
    onDragLeave: (e: DragEvent) => {
      const to = e.relatedTarget as Node | null;
      if (to !== null && (e.currentTarget as Node).contains(to)) return;
      setOver((cur) => (cur?.id === id && cur.how === how ? null : cur));
    },
    onDrop: (e: DragEvent) => {
      if (!carries(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const key = e.dataTransfer.getData(DRAG_TYPE);
      setOver(null);
      if (key !== "") onDrop(key as TrackKey, target, how ?? "version");
    },
  });
  return { over, bind, clear: () => setOver(null) };
}
