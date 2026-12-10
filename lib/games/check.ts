import { createHash } from "node:crypto";
import { setImmediate as breathe } from "node:timers/promises";

import type { Game } from "@gt/domain/game";
import { readingFindings } from "@gt/domain/gameReadings";
import { searching, type Searched } from "@gt/domain/gameSearch";
import type { Finding } from "@gt/domain/gameValidate";

// THE STATE SEARCH, RUN ON A SERVER (spark game-engine WP-A, WP-E): @gt/domain/gameExplore in slices, for the agent's `check` and
// the room's. The Lantern Quarter is half a million positions and two seconds of work, so it runs on request and gives the
// event loop back every SLICE_MS: a page or a stream is served in between. The search carries its readings of the choices
// (@gt/domain/gameReadings, tiger C3): re-done and echo are warnings here, but for the ones the owner settled as written. It
// proves every promise the game holds (@gt/domain/gamePromiseSearch, tiger L1); a KEPT one broken is a finding, a draft's
// answer only informs.
//
// ONE AT A TIME. A search may hold 0.6 GB at CHECK_STATES and 1.2 GB at the most a caller may ask, so two are never in memory
// together: a request for the one running - the same game as it was last written, to the same limit - joins it, and any
// other waits its turn. The queue is on globalThis because the server loads this module once per bundle: the MCP route
// and the room's acts would otherwise each have a queue of their own.

/** The states a search may hold: twice The Lantern Quarter's. Measured on it with a counter loop added (2026-12-08): 0.6 GB
 *  of memory at this, 1.2 GB at the most a caller may ask. */
export const CHECK_STATES = 1_000_000;
export const CHECK_STATES_MAX = 2_000_000;
const SLICE_MS = 10;

async function explored(g: Game, maxStates: number): Promise<Searched> {
  const it = searching(g, { maxStates, ...(g.promises === undefined ? {} : { promises: g.promises }) });
  let since = performance.now();
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
    if (performance.now() - since < SLICE_MS) continue;
    await breathe();
    since = performance.now();
  }
}

type Desk = { readonly open: Map<string, Promise<Searched>>; last: Promise<unknown> };
declare global {
  var __gtGameSearches: Desk | undefined;
}
const desk = (): Desk => (globalThis.__gtGameSearches ??= { open: new Map(), last: Promise.resolve() });

/** What a search is joined by: the game's content, never its slug and stamp - an as-if game (@gt/domain/gameAsIf) shares the
 *  slug, and a hand-edited copy kept the stamp it was copied with (tiger S1). The stamp itself is left out. */
export function contentKey(g: Game): string {
  const { updatedAt: _u, ...rest } = g;
  return createHash("sha1").update(JSON.stringify(rest)).digest("hex");
}

/** The search of a game as it is written now; `run` is the search itself, for a test to watch. */
export function searchGame(g: Game, maxStates: number = CHECK_STATES, run: typeof explored = explored): Promise<Searched> {
  const d = desk();
  const key = `${contentKey(g)} ${maxStates}`;
  const same = d.open.get(key);
  if (same !== undefined) return same;
  const mine = d.last.then(() => run(g, maxStates)).finally(() => d.open.delete(key));
  d.open.set(key, mine);
  // The next in line waits for this one to end, however it ends: its failure is its own callers' to hear.
  d.last = mine.then(
    () => undefined,
    () => undefined,
  );
  return mine;
}

/** Each kept promise the search broke, or that names what the game no longer holds: a defect, as a stuck screen is. */
function promiseFindings(g: Pick<Game, "promises">, x: Searched): readonly Finding[] {
  return (g.promises ?? []).flatMap((p): Finding[] => {
    const r = x.promises.find((y) => y.id === p.id);
    if (p.kept !== true || r === undefined) return [];
    if (r.gap !== undefined) return [{ kind: "promise-broken", screenId: p.holds.screen, at: p.id, message: `The kept promise “${p.says}” cannot hold: ${r.gap}.` }];
    return r.state === "broken" ? [{ kind: "promise-broken", screenId: r.walk?.screenId ?? p.holds.screen, at: p.id, message: `The kept promise “${p.says}” is broken on ${r.walk?.screenId ?? p.holds.screen}, ${r.walk?.picks.length ?? 0} picks in.` }] : [];
  });
}

/** The findings a search leaves standing, and the screens whose `may-strand` it cleared: the one finding a finished search can
 *  settle, on every screen where no player was ever left without a way on. The search's re-done and echo join them as
 *  warnings, but for the keys in `marks`, which the owner settled as written (./settled.ts). */
export function settled(g: Pick<Game, "screens" | "promises">, found: readonly Finding[], x: Searched, marks: readonly string[] = []): { readonly findings: readonly Finding[]; readonly cleared: readonly string[] } {
  const stuck = new Set(x.stuck.map((s) => s.screenId));
  const clears = (f: Finding): boolean => x.complete && f.kind === "may-strand" && f.screenId !== undefined && !stuck.has(f.screenId);
  const setsOf = (screenId: string, choiceId: string) => g.screens.find((s) => s.id === screenId)?.choices.find((c) => c.id === choiceId)?.sets ?? [];
  return {
    findings: [...found.filter((f) => !clears(f)), ...readingFindings(x.readings, new Set(marks), setsOf), ...promiseFindings(g, x)],
    cleared: found.flatMap((f) => (clears(f) && f.screenId !== undefined ? [f.screenId] : [])),
  };
}
