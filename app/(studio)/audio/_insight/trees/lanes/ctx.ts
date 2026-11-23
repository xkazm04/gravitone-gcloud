"use client";

// LANES, THE SHARED HANDS - what every tile, card and loose card reaches for, held once by
// ../TreesLanes.tsx so the recursive tree does not thread a dozen props through every level.
import { createContext, useContext } from "react";

import type { TrackHow, TrackKey, TreeTrack } from "../view.ts";

export type How = Exclude<TrackHow, "root">;

export type LanesHands = {
  readonly focused: TrackKey | null;
  readonly dim: number;
  readonly playing: string | null;
  /** The track being placed (pressed "place", or dragged); tiles turn into targets. */
  readonly armed: TrackKey | null;
  readonly how: How;
  readonly now: number;
  readonly play: (t: TreeTrack) => void;
  readonly focus: (song: string, key: TrackKey) => void;
  readonly setDim: (d: number) => void;
  readonly score: (key: TrackKey, dim: string, value: number | null) => void;
  readonly arm: (key: TrackKey | null) => void;
  /** Put the armed (or dragged) track under `parent` in `song`. */
  readonly drop: (song: string, parent: TrackKey, key?: TrackKey) => void;
  readonly unmatch: (key: TrackKey) => void;
};

export const LanesCtx = createContext<LanesHands | null>(null);

export function useHands(): LanesHands {
  const h = useContext(LanesCtx);
  if (h === null) throw new Error("lanes: a tile outside TreesLanes");
  return h;
}

/** The drag payload's type: a track key, readable only by this desk. */
export const DRAG_TYPE = "application/x-gravitone-track";
