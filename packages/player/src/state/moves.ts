import type { Choice } from "@gt/domain/game";
import { chanceOf, oddsWord, type GameMechanics } from "@gt/domain/gameMechanics";
import { seenKey } from "@gt/domain/gameText";
import type { FlagState } from "@gt/domain/gameExpr";
import { offered, routeOf, rulesOf, shown, stepTo, takenKey, takenOn, wayOf, initialFlags } from "@gt/domain/gamePlay";
import { advance, arrive, back, type Play } from "@gt/domain/gameRun";
import { reachTo } from "@gt/domain/gameReach";
import type { Profile } from "@gt/domain/gameSave";

import { screenOf, standing, type PlayerGame } from "../game.ts";

// A PLAYER'S MOVES OVER THE STORY'S RULES (spark game-engine WP-B2), pure: what skip does with unread text, what a moment
// adds to what was seen, how the history jumps, how a scene is played again. @gt/domain/gameRun makes every step.

/** Whether every line is read and what is up is choices, an ending, or nothing to go on with. */
export function atRest(g: PlayerGame, p: Play): boolean {
  const here = standing(g, p);
  if (here === undefined) return true;
  return here.line === undefined || (here.screen.ending !== undefined && p.line >= here.lines.length);
}

export type OpenChoice = {
  readonly id: string;
  readonly label: string;
  readonly locked?: true;
  readonly note?: string;
  /** Its number among the open ones, from 1. */
  readonly key?: number;
  /** Taken in an earlier run (mechanics `flowchart` with `marks`). */
  readonly taken?: true;
  /** A check's chance as the game shows it (mechanics `checks`): "58%", or its band's word; absent when hidden. */
  readonly odds?: string;
};

/** A game as the choice menu reads it: what the player reads, and the mechanics switched on. */
export type ChoiceGame = PlayerGame & { readonly mechanics?: GameMechanics };

/** A check's chance under the flags held now, in the game's words; absent with checks off, odds hidden, or no check. */
export function oddsOf(m: GameMechanics | undefined, c: Pick<Choice, "check">, flags: FlagState): string | undefined {
  const checks = m?.checks;
  if (checks === undefined || c.check === undefined || checks.odds === "hidden") return undefined;
  const stat = c.check.stat === undefined ? undefined : flags[c.check.stat];
  const chance = chanceOf(checks.dice, typeof stat === "number" ? stat : 0, c.check.target);
  return checks.odds === "exact" ? `${Math.round(chance * 100)}%` : oddsWord(chance, checks.bands);
}

/** The choices a player sees once the lines are read: the open ones numbered, the closed ones in their place, locked.
 *  With the profile, a choice an earlier run took is marked, when the game's flowchart asks for marks. */
export function choicesAt(g: ChoiceGame, p: Play | undefined, profile?: Pick<Profile, "choices">): readonly OpenChoice[] {
  const here = standing(g, p);
  if (p === undefined || here === undefined || here.line !== undefined || here.screen.ending !== undefined) return [];
  const before = g.mechanics?.flowchart?.marks === true && profile !== undefined ? new Set(profile.choices) : undefined;
  const flags = here.step.flags;
  const sid = here.screen.id;
  let n = 0;
  return shown(here.screen, flags, takenOn(p.walk)).map(({ choice: c, open }): OpenChoice => {
    const taken = before?.has(takenKey(sid, c.id)) === true ? { taken: true as const } : {};
    if (!open) return { id: c.id, label: c.label, locked: true, ...(c.closedNote === undefined ? {} : { note: c.closedNote }), ...taken };
    const odds = oddsOf(g.mechanics, c, flags);
    return { id: c.id, label: c.label, key: ++n, ...taken, ...(odds === undefined ? {} : { odds }) };
  });
}

/** Whether a play has no way on and is no ending: a finding of the game's, shown and never hidden. */
export function strandedAt(g: PlayerGame, p: Play | undefined): boolean {
  const here = standing(g, p);
  if (p === undefined || here === undefined || here.line !== undefined || here.screen.ending !== undefined) return false;
  const taken = takenOn(p.walk);
  return offered(here.screen, here.step.flags, taken).length === 0 && routeOf(here.screen, here.step.flags, taken) === undefined;
}

/** The line up, as what was seen names it. */
export function lineKey(g: PlayerGame, p: Play): string | undefined {
  const here = standing(g, p);
  return here?.line === undefined ? undefined : seenKey(here.screen.id, here.line);
}

/** What standing here adds to what was seen: the screen, the line up, the choice that led here, the ending once its lines
 *  are read. */
export function seenAt(g: PlayerGame, p: Play): Omit<Profile, "v" | "slug"> {
  const here = standing(g, p);
  if (here === undefined) return { lines: [], screens: [], choices: [], endings: [] };
  const key = lineKey(g, p);
  const from = p.walk.at(-2)?.screen;
  const way = here.step.via !== undefined && "choice" in here.step.via ? wayOf(here.step) : undefined;
  return {
    lines: key === undefined ? [] : [key],
    screens: [here.screen.id],
    choices: from === undefined || way === undefined ? [] : [takenKey(from, way)],
    endings: here.screen.ending !== undefined && p.line >= here.lines.length - 1 ? [here.screen.id] : [],
  };
}

/** One beat of skip. It stops where there is something to choose, and on the first line not read before - that line is
 *  up, waiting - unless the player skips unread text too. */
export function skipBeat(g: PlayerGame, p: Play, seen: ReadonlySet<string>, unseen: boolean): { readonly play: Play; readonly stop: boolean; /** The line it stopped on is new. */ readonly fresh: boolean } {
  const next = advance(g, p);
  if (next === p) return { play: p, stop: true, fresh: false };
  const key = lineKey(g, next);
  const fresh = key !== undefined && !seen.has(key);
  return { play: next, stop: atRest(g, next) || (fresh && !unseen), fresh: fresh && !unseen };
}

/** Back to a line of the walk, one step at a time, so forward can retrace all of it. */
export function backTo(g: PlayerGame, p: Play, step: number, line: number): Play {
  let at = p;
  while (at.walk.length - 1 > step || (at.walk.length - 1 === step && at.line > line)) {
    const was = back(g, at);
    if (was === at) return at;
    at = was;
  }
  return at;
}

/** A scene on its own, to play again: under flags a player can hold there when its lines ask for any, else as it is. */
export function sceneAlone(g: PlayerGame, screenId: string): Play | undefined {
  const s = screenOf(g, screenId);
  if (s === undefined) return undefined;
  const asked = s.lines.some((l) => l.when !== undefined);
  const flags = (asked ? reachTo(g, screenId)?.flags : undefined) ?? stepTo(s, initialFlags(g), undefined, rulesOf(g).bounds).flags;
  return arrive([{ screen: s.id, flags }]);
}
