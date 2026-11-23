// LANES, PURE READS - what one lane draws from a placed song (direction A, spark rubric-song-trees).
// The SPINE is the lane's top line: root, then each node's first child. Best-first placement
// (../place.ts) makes the first child the branch holding the higher mean, so the spine is the
// song's best line read left to right, and every other branch hangs below it.
import type { PlacedNode, PlacedSong, TrackHow } from "../view.ts";

export type Level = "spine" | "tree" | "open";

/** The best line: root, then each first child, as far as it goes. */
export function spineOf(n: PlacedNode): PlacedNode[] {
  const out: PlacedNode[] = [];
  let at: PlacedNode | undefined = n;
  while (at !== undefined) {
    out.push(at);
    at = at.children[0];
  }
  return out;
}

/** The node with only its first child kept, all the way down: the spine as a tree. */
export function spineTree(n: PlacedNode): PlacedNode {
  const first = n.children[0];
  return { ...n, children: first === undefined ? [] : [spineTree(first)] };
}

/** Tracks off the best line: what a folded lane does not draw. */
export const offSpine = (s: PlacedSong): number => s.count - spineOf(s.tree).length;

/** The edge's three-letter tag; the full word goes to the accessible name. */
export const HOW_TAG: Readonly<Record<Exclude<TrackHow, "root">, string>> = { version: "ver", master: "mst", cover: "cov", remake: "rmk" };

/** Seconds as m:ss; null when the duration was never read. */
export const clock = (s: number | null): string | null => (s === null ? null : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

const DAY = 86_400_000;
/** Age in whole days against `now` (the render's clock), `0 d` for today. */
export const ageOf = (iso: string, now: number): string => `${Math.max(0, Math.floor((now - Date.parse(iso)) / DAY))} d`;

/** The provider's one-letter mark on a tile; the word stays in the accessible name. */
export const providerMark = (p: string): string => p.slice(0, 1).toUpperCase();
