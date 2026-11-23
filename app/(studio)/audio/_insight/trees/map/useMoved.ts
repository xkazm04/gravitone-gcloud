"use client";

// WHAT A RE-PLACE MOVED - compares each track's world position with the last layout's, lights the
// moved ones for a beat (the settle ring) and reports how far the selected track travelled, so the
// camera can follow it instead of losing it to the glide. The diff is taken while rendering, from
// the previous layout kept in state (React's "information from previous renders" pattern).
import { useEffect, useState } from "react";

import type { TrackKey } from "../view.ts";
import type { MapLayout } from "./layout.ts";

const LIT_MS = 1400;

type Shift = { readonly lit: ReadonlySet<TrackKey>; readonly dx: number; readonly dy: number };
const NONE: Shift = { lit: new Set(), dx: 0, dy: 0 };

const posOf = (l: MapLayout): Map<TrackKey, { x: number; y: number }> => {
  const m = new Map<TrackKey, { x: number; y: number }>();
  for (const n of l.nodes.values()) m.set(n.key, { x: n.x, y: n.y });
  for (const n of l.loose) m.set(n.key, { x: n.x, y: n.y });
  return m;
};

function diff(was: MapLayout, now: MapLayout, selected: TrackKey | null): Shift {
  const a = posOf(was);
  const b = posOf(now);
  const lit = new Set<TrackKey>();
  for (const [k, p] of b) {
    const q = a.get(k);
    if (q !== undefined && (q.x !== p.x || q.y !== p.y)) lit.add(k);
  }
  const p = selected === null ? undefined : a.get(selected);
  const q = selected === null ? undefined : b.get(selected);
  return p === undefined || q === undefined ? { lit, dx: 0, dy: 0 } : { lit, dx: q.x - p.x, dy: q.y - p.y };
}

export function useMoved(layout: MapLayout, selected: TrackKey | null, follow: (dx: number, dy: number) => void): ReadonlySet<TrackKey> {
  const [prev, setPrev] = useState(layout);
  const [shift, setShift] = useState<Shift>(NONE);
  if (prev !== layout) {
    setPrev(layout);
    setShift(diff(prev, layout, selected));
  }

  useEffect(() => {
    if (shift.lit.size === 0) return;
    if (shift.dx !== 0 || shift.dy !== 0) follow(shift.dx, shift.dy);
    const t = setTimeout(() => setShift(NONE), LIT_MS);
    return () => clearTimeout(t);
    // follow is the camera's stable callback; the shift is what this effect answers.
  }, [shift, follow]);

  return shift.lit;
}
