"use client";

// WHERE RANDOM PLAYERS GO, HELD FOR THE VISIT (tiger S3): one read per game as it was last written (updatedAt), shared by the
// ribbon's heat strip and the lines department, so the two never ask twice. The server keeps the plays per updatedAt too
// (lib/games/reach.ts); a write the room sees asks again after the room has been still for a moment, so a run of edits is
// one read, not one per keystroke. Loaded only with ./ReachStrip.tsx and ./ReachLines.tsx, never with the room. The Server
// Actions are imported when first called (`reachActs`): a static import of their module would carry its zod door into the
// browser (tests/next-gates/client-closure.test.ts), and the room's own acts are its page's to hand down.
import { useEffect, useSyncExternalStore } from "react";

import type { ReachRead } from "../../../../../lib/games/reach.ts";

export type ReachHeld = { readonly running: boolean; readonly reach?: ReachRead; readonly error?: string };

const HELD = new Map<string, ReachHeld>();
const subs = new Set<() => void>();
const IDLE: ReachHeld = { running: false };
const asked = new Map<string, string>();
const put = (slug: string, h: ReachHeld): void => {
  HELD.set(slug, h);
  for (const fn of subs) fn();
};
const subscribe = (fn: () => void): (() => void) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

/** Quiet time after a write before the plays are asked for again. */
const SETTLE_MS = 1_500;

/** ../_actions/reach.ts, loaded on first use. */
export const reachActs = (): Promise<typeof import("../_actions/reach.ts")> => import("../_actions/reach.ts");

async function read(slug: string, updatedAt: string): Promise<void> {
  if (asked.get(slug) === updatedAt) return;
  asked.set(slug, updatedAt);
  const was = HELD.get(slug);
  put(slug, { ...was, running: true });
  const r = await reachActs()
    .then((a) => a.reachAction({ slug }))
    .catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
  // A newer write asked meanwhile: its answer is the one to keep.
  if (asked.get(slug) !== updatedAt) return;
  put(slug, r.ok ? { running: false, reach: r.value } : { running: false, ...(was?.reach === undefined ? {} : { reach: was.reach }), error: r.error.error });
}

/** The reach of the game in the room; asked on first sight, and again once a write has settled. */
export function useReach(slug: string, updatedAt: string): ReachHeld {
  useEffect(() => {
    const first = !HELD.has(slug);
    const t = window.setTimeout(() => void read(slug, updatedAt), first ? 0 : SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [slug, updatedAt]);
  return useSyncExternalStore(subscribe, () => HELD.get(slug) ?? IDLE, () => IDLE);
}

/** A share as the room prints it: 0.336 -> "34%", under one percent "<1%". */
export const pct = (x: number): string => (x > 0 && x < 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
