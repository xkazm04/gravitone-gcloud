// Where the stage is scrolled, outside React: the stage writes it on every scroll frame and the ribbon repaints its
// window from it, so a scroll re-renders nothing (performance: no per-frame churn). One store per room.
import type { StageGeom } from "./geometry.ts";

export type StageView = { readonly x: number; readonly w: number; readonly geom: StageGeom | null };

export type ViewStore = {
  readonly get: () => StageView;
  readonly set: (v: StageView) => void;
  readonly subscribe: (fn: () => void) => () => void;
};

export function viewStore(): ViewStore {
  let v: StageView = { x: 0, w: 0, geom: null };
  const subs = new Set<() => void>();
  return {
    get: () => v,
    set: (next) => {
      v = next;
      for (const fn of subs) fn();
    },
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
