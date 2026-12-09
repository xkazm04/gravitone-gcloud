// THE MECHANICS IN THE ROOM'S WORDS (spark game-mechanics WP-5): a flag's bounds, how it is shown and whose trust it is; a
// check's roll and chance; a live screen's turns. Beside ./words.ts and not in it: these are read only by what loads with the
// Rules desk (./RulesDesk.tsx, ./RulesParts.tsx), and ./words.ts loads with every room. When @gt/domain/gameWords gains its
// own mechanics words (WP-1), these give way to them.
import type { Check, Flag } from "@gt/domain/game";
import { chanceOf, MECHANICS, oddsWord, type GameMechanics } from "@gt/domain/gameMechanics";

/** "0..5", "from 0", "up to 5", or nothing for an unbounded flag. */
export function boundsWords(f: Pick<Flag, "min" | "max">): string | undefined {
  if (f.min !== undefined && f.max !== undefined) return `${f.min}..${f.max}`;
  if (f.min !== undefined) return `from ${f.min}`;
  if (f.max !== undefined) return `up to ${f.max}`;
  return undefined;
}

/** The chips a flag's mechanics read as: bounds, shown-as with its label, whose trust. */
export function flagRuleWords(f: Flag, roleName: (id: string) => string): readonly string[] {
  const b = boundsWords(f);
  return [...(b === undefined ? [] : [b]), ...(f.show === undefined ? [] : [`${f.show.as} · ${f.show.label}`]), ...(f.about === undefined ? [] : [`trust · ${roleName(f.about)}`])];
}

/** The roll a check asks: "2d6 + nerve ≥ 9". The stat's bonus is the flag's value at play, so it is named, not counted. */
export function rollWords(c: Check, m: GameMechanics | undefined): string {
  const dice = (m?.checks ?? MECHANICS.checks.defaults).dice;
  return `${dice}${c.stat === undefined ? "" : ` + ${c.stat}`} ≥ ${c.target}`;
}

/** A check's chance as the player is shown it, at a bonus of `bonus` (the stat's starting value): "58%", a band's word, or
 *  nothing when the odds are hidden. Checks off: the plain choice, which always succeeds. */
export function chanceWords(c: Check, m: GameMechanics | undefined, bonus: number): string | undefined {
  const k = m?.checks;
  if (k === undefined) return "plain choice";
  const p = chanceOf(k.dice, bonus, c.target);
  if (k.odds === "hidden") return undefined;
  return k.odds === "exact" ? `${Math.round(p * 100)}%` : oddsWord(p, k.bands);
}

/** "4 turns", "1 turn". */
export const turnsWords = (n: number): string => `${n} ${n === 1 ? "turn" : "turns"}`;

/** A chance band's edge as a whole percent, and back. */
export const pct = (x: number): number => Math.round(x * 100);
