"use client";

// STUB (WP0): the Outline direction's builder replaces this file.
import type { TreesState } from "./useTrees.ts";
import type { TrackKey, TreeTrack } from "./view.ts";

export type TreesProps = { readonly trees: TreesState; readonly trackOf: (key: TrackKey) => TreeTrack | undefined };

export function TreesOutline({ trees }: TreesProps) {
  return <p>{trees.placed.songs.length} songs · {trees.placed.loose.length} loose</p>;
}
