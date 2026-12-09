import { rollOf, type Dice } from "@gt/domain/gameMechanics";
import { checkAt, type Roll, type Step } from "@gt/domain/gamePlay";
import { rollAhead, type Play } from "@gt/domain/gameRun";

import { standing, type PlayerGame } from "../game.ts";
import type { OpenChoice } from "../state/moves.ts";
import { mechanicsOf } from "./counters.ts";

// A CHOICE THAT IS A RISK, AS PLAYED (spark game-mechanics WP-2, idea 4), pure but for the dice: the roll made once, as the
// choice is taken, and kept on the walk (@gt/domain/gameRun), so a reload, back or forward never rolls again; the odds a
// checked choice shows; and the cue the stage plays after it.

/** [0, 1) from the platform's own generator: a roll a player could farm by timing would be no roll. */
export function cryptoRng(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] ?? 0) / 2 ** 32;
}

/** The roll for taking `choiceId` where the play stands; absent for a choice with no check, or with checks off. Back over a
 *  checked choice and the same pick again replays the roll it had: going back is not a second throw. */
export function rollFor(g: PlayerGame, p: Play, choiceId: string, rng: () => number = cryptoRng): Roll | undefined {
  const here = standing(g, p);
  const m = mechanicsOf(g);
  const choice = here?.screen.choices.find((c) => c.id === choiceId);
  const dice = m?.checks?.dice;
  const at = here === undefined || choice === undefined ? undefined : checkAt({ mechanics: m }, choice, here.step.flags);
  if (at === undefined || dice === undefined || choice?.check === undefined) return undefined;
  const kept = rollAhead(p, choiceId);
  if (kept !== undefined) return kept;
  const value = rollOf(dice, rng);
  return { value, ok: value + at.bonus >= choice.check.target };
}

/** The odds of a checked choice in the place a frame already draws beside a choice's label, so every frame shows them. A
 *  locked choice keeps the note that says why it is shut. */
export const withOdds = (choices: readonly OpenChoice[]): readonly OpenChoice[] =>
  choices.map((c) => (c.odds === undefined || c.locked === true ? c : { ...c, note: c.note === undefined ? c.odds : `${c.note} · ${c.odds}` }));

export type DiceCue = {
  /** The arrival it belongs to: one cue per arrival, never again on a later line. */
  readonly key: number;
  readonly dice: Dice;
  readonly value: number;
  readonly ok: boolean;
};

/** The cue of arriving at `step` by a rolled choice; only a roll this player made (with its value) has faces to show. */
export function diceOf(g: PlayerGame, step: Step | undefined, key: number): DiceCue | undefined {
  const via = step?.via;
  const roll = via !== undefined && "choice" in via ? via.roll : undefined;
  const dice = mechanicsOf(g)?.checks?.dice;
  if (roll?.value === undefined || dice === undefined) return undefined;
  return { key, dice, value: roll.value, ok: roll.ok };
}

/** The faces a sum shows: two dice for 2d6, read low to high, else the one die. */
export function facesOf(c: Pick<DiceCue, "dice" | "value">): readonly number[] {
  if (c.dice !== "2d6") return [c.value];
  const a = Math.max(1, Math.min(6, c.value - 1));
  const b = Math.max(1, Math.min(6, c.value - a));
  return [Math.min(a, b), Math.max(a, b)];
}
