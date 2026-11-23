// The Production Room's spelling of the work: act numerals, counts, a condition and a flag write. One place, so the
// card, the inspector and the production page never word one choice two ways (the winner wrote whenTxt/setTxt once
// and the act numeral four ways; contest games-story-tree-r2 C/1 room.js 85-87).
import type { Assign, Cond, EndingKind } from "@gt/domain/game";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export const roman = (n: number): string => ROMAN[n] ?? String(n);

const NUM = new Intl.NumberFormat("en-US");

export const fmt = (n: number): string => NUM.format(n);

const OPS: Readonly<Record<Cond["op"], string>> = { eq: "=", ne: "≠", gt: ">", lt: "<" };

export const whenText = (c: Cond): string => `if ${c.flag} ${OPS[c.op]} ${String(c.value)}`;

export function setText(a: Assign): string {
  if (a.op === "add" && typeof a.value === "number") return `${a.flag} ${a.value >= 0 ? "+" : "−"}${Math.abs(a.value)}`;
  return `${a.flag} = ${String(a.value)}`;
}

/** The chip tone an ending kind reads in, everywhere it is drawn (card tag, ribbon, endings list, banner). */
export const ENDING_TONE: Readonly<Record<EndingKind, "rose" | "emerald" | "neutral">> = { bad: "rose", good: "emerald", neutral: "neutral" };

/** A role id's spoken name; the narrator and a role the game does not declare keep their own words. */
export const NARRATOR_NAME = "Narrator";
