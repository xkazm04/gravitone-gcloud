import type { FlagState, FlagValue } from "./gameExpr.ts";
import { clampTo, hereOf, initialFlags, routeOf, rulesOf, stepsFrom, takenKey, takenOn, wayOf, type PlayRules, type PlayScreen, type Step, type Walk } from "./gamePlay.ts";
import { arrive, linesAt, startPlay, type Play, type RunGame } from "./gameRun.ts";
import type { GameSave } from "./gameSave.ts";
import { inDomain } from "./gameValidate.flags.ts";

// A SAVE READ AGAINST THE GAME AS IT IS NOW (spark game-engine WP-A). The story may have been edited since: screens
// removed, lines rewritten or moved, flags declared, dropped or given another type. The save always loads, what had to
// give is told, and nothing is passed over in silence. Pure: neither the save nor the game is changed.
//
//   the walk   is kept up to the first screen that is gone. The player stands on the one before it, where they left it.
//              When the very first is gone there is nothing to stand on: the game starts again;
//   the flags  in every step, so back agrees with here: a flag declared since takes its initial value, a value outside
//              its domain or its bounds goes back to the initial one, and a flag no longer declared is dropped;
//   the line   is found by its id among the lines spoken there. One that is gone, or no longer spoken, starts the screen
//              again: a line read twice is better than one never read;
//   the future is kept as far as it can still be walked, so forward never names a way that is closed. It also ends,
//              untold, before a checked choice (checks on) whose roll the save did not keep (`play.rolls`), as replaying one as a
//              success would turn a fail undone into a win. Choosing it again rolls, as choosing anything does.
//   a roll     on a walk step is kept as saved: the walk replays the outcome the player rolled.
//
// A flag is told once, whatever the number of steps it changed in. Changes carry ids only; the player's shell words them.

export type SaveChange =
  /** `screen`, the save's first, is gone: the game starts again. */
  | { readonly kind: "restarted"; readonly screen: string }
  /** `screen` is gone: the player stands on `at`, and `steps` steps were lost. */
  | { readonly kind: "walk-cut"; readonly screen: string; readonly at: string; readonly steps: number }
  | { readonly kind: "flag-added"; readonly flag: string; readonly value: FlagValue }
  /** `was` is the newest value that no longer fits. */
  | { readonly kind: "flag-reset"; readonly flag: string; readonly was: FlagValue; readonly value: FlagValue }
  | { readonly kind: "flag-removed"; readonly flag: string }
  | { readonly kind: "line-lost"; readonly screen: string; readonly line: string }
  /** `way`, a choice or route id, can no longer be taken from `screen`: forward ends there. */
  | { readonly kind: "future-cut"; readonly screen: string; readonly way: string };

export type Reconciled = { readonly play: Play; readonly changes: readonly SaveChange[] };

/** The walk with every step's flags as the game declares them; a step that already fits is the same object. */
function reflag(g: RunGame, w: Walk): { readonly walk: Walk; readonly changes: readonly SaveChange[] } {
  const initial = initialFlags(g);
  const bounds = rulesOf(g).bounds;
  const declared = new Map(g.flags.map((f) => [f.name, f]));
  const told = new Map<string, SaveChange>();
  const walk = w.map((st): Step => {
    const flags: Record<string, FlagValue> = {};
    let same = true;
    const change = (c: Extract<SaveChange, { readonly flag: string }>): void => {
      same = false;
      told.set(`${c.kind} ${c.flag}`, c);
    };
    for (const [name, f] of declared) {
      const value = initial[name] ?? f.initial;
      const was = Object.hasOwn(st.flags, name) ? st.flags[name] : undefined;
      // A declaration whose own initial value does not fit is the validator's to name; a save may hold that value.
      if (was !== undefined && (was === value || (inDomain(f, was) && (typeof was !== "number" || clampTo(was, bounds.get(name)) === was)))) {
        flags[name] = was;
        continue;
      }
      flags[name] = value;
      change(was === undefined ? { kind: "flag-added", flag: name, value } : { kind: "flag-reset", flag: name, was, value });
    }
    for (const name of Object.keys(st.flags)) if (!declared.has(name)) change({ kind: "flag-removed", flag: name });
    return same ? st : { ...st, flags: flags satisfies FlagState };
  });
  return { walk, changes: [...told.values()] };
}

/** Every line read: the choices are up, or the last line is when the way on is a route (./gameRun.ts advance). */
function readThrough(s: PlayScreen, here: Step, w: Walk, lines: number): number {
  return routeOf(s, here.flags, takenOn(w)) === undefined ? lines : Math.max(0, lines - 1);
}

/** How much of the future can still be walked from the end of `w`, and the first way that cannot. */
function retrace(find: (id: string) => PlayScreen | undefined, w: Walk, future: readonly string[], rules: PlayRules, rolls: Play["rolls"]): { readonly future: readonly string[]; readonly rolls?: Play["rolls"]; readonly cut?: SaveChange } {
  let here = hereOf(w);
  const taken = new Set(takenOn(w));
  for (const [n, way] of future.entries()) {
    if (here === undefined) return { future: [] };
    const from: Step = here;
    const s = find(from.screen);
    const kept = rolls?.[w.length + n];
    const outs = s === undefined || s.ending !== undefined ? [] : stepsFrom(find, from, taken, rules).filter((x) => wayOf(x) === way);
    const checked = outs.some((x) => x.via !== undefined && "roll" in x.via && x.via.roll !== undefined);
    // A checked way goes on only where the save kept its roll; without one it ends here, untold.
    if (checked && kept === undefined) return { future: future.slice(0, n), ...rollsAhead(rolls, w.length, n) };
    const next: Step | undefined = checked ? outs.find((x) => x.via !== undefined && "roll" in x.via && x.via.roll?.ok === kept?.ok) : outs[0];
    if (next === undefined) return { future: future.slice(0, n), ...rollsAhead(rolls, w.length, n), cut: { kind: "future-cut", screen: from.screen, way } };
    if (next.via !== undefined && "choice" in next.via) taken.add(takenKey(from.screen, way));
    here = next;
  }
  return { future, ...rollsAhead(rolls, w.length, future.length) };
}

/** The rolls of the first `n` ways ahead of a walk `len` long: a roll goes with the future it belongs to. */
function rollsAhead(rolls: Play["rolls"], len: number, n: number): { readonly rolls?: Play["rolls"] } {
  if (rolls === undefined) return {};
  const out: Record<number, NonNullable<Play["rolls"]>[number]> = {};
  for (let i = 0; i < n; i++) {
    const r = rolls[len + i];
    if (r !== undefined) out[len + i] = r;
  }
  return Object.keys(out).length === 0 ? {} : { rolls: out };
}

export function reconcile(save: GameSave, g: RunGame): Reconciled {
  const byId = new Map(g.screens.map((s) => [s.id, s]));
  const saved = save.play.walk;
  const gone = saved.findIndex((st) => !byId.has(st.screen));
  const fitted = reflag(g, gone < 0 ? saved : saved.slice(0, gone));
  const walk = fitted.walk;
  const here = hereOf(walk);
  const s = here === undefined ? undefined : byId.get(here.screen);
  // A game with no start screen either has nothing to stand on: an empty walk, which every act of ./gameRun.ts leaves be.
  if (here === undefined || s === undefined) return { play: startPlay(g) ?? arrive([]), changes: [{ kind: "restarted", screen: saved[0]?.screen ?? save.screenId }] };

  const lines = linesAt(s, here);
  const through = readThrough(s, here, walk, lines.length);
  const lost = gone < 0 ? undefined : saved[gone];
  // The ways ahead led on from a place the walk no longer reaches.
  if (lost !== undefined)
    return { play: { walk, line: through, future: [] }, changes: [{ kind: "walk-cut", screen: lost.screen, at: here.screen, steps: saved.length - gone }, ...fitted.changes] };

  const lineId = save.play.lineId;
  const found = lineId === undefined ? through : lines.findIndex((l) => l.id === lineId);
  const ahead = retrace((id) => byId.get(id), walk, save.play.future, rulesOf(g), save.play.rolls);
  return {
    play: { walk, line: Math.max(0, found), future: ahead.future, ...(ahead.rolls === undefined ? {} : { rolls: ahead.rolls }) },
    changes: [...fitted.changes, ...(lineId !== undefined && found < 0 ? [{ kind: "line-lost", screen: here.screen, line: lineId } as const] : []), ...(ahead.cut === undefined ? [] : [ahead.cut])],
  };
}
