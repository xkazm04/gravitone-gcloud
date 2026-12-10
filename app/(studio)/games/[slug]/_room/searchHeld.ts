"use client";

// THE STATE SEARCH'S ANSWER, HELD FOR THE VISIT (spark game-engine WP-E; tiger C3): one per game, outside the inspector,
// which is built anew for every screen in hand. ./StateSearch.tsx asks and reads it; ./ChoiceWeights.tsx reads the
// readings of the choice rows from it. A settle changes only the marks it holds: the search stays the one it was.
import { useSyncExternalStore } from "react";

import type { GameChecked } from "../_actions/staging.ts";
import type { RoomActs } from "./acts.ts";

export type Held = { readonly running: boolean; readonly found?: GameChecked; readonly error?: string };
const HELD = new Map<string, Held>();
const subs = new Set<() => void>();
const IDLE: Held = { running: false };
const put = (slug: string, h: Held): void => {
  HELD.set(slug, h);
  for (const fn of subs) fn();
};
const subscribe = (fn: () => void): (() => void) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

/** The search of a game as the visit holds it. */
export const useHeld = (slug: string): Held => useSyncExternalStore(subscribe, () => HELD.get(slug) ?? IDLE, () => IDLE);

export async function search(slug: string, check: RoomActs["check"]): Promise<void> {
  const was = HELD.get(slug);
  if (was?.running === true) return;
  put(slug, { ...was, running: true });
  const r = await check({ slug }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
  put(slug, r.ok ? { running: false, found: r.value } : { running: false, ...(was?.found === undefined ? {} : { found: was.found }), error: r.error.error });
}

/** The readings settled as written, as the owner's act answered them. */
export function settledNow(slug: string, marks: readonly string[]): void {
  const was = HELD.get(slug);
  if (was?.found !== undefined) put(slug, { ...was, found: { ...was.found, settled: marks } });
}
