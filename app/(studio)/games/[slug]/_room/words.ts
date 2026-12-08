// The Production Room's spelling of the work: act numerals, counts, names. One place, so the card, the inspector and the
// production page never word one thing two ways (the winner wrote the act numeral four ways; contest games-story-tree-r2
// C/1 room.js 85-87). A condition and a write are @gt/domain/gameWords, bound to the game by ./model.ts.
import type { EndingKind } from "@gt/domain/game";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export const roman = (n: number): string => ROMAN[n] ?? String(n);

const NUM = new Intl.NumberFormat("en-US");

export const fmt = (n: number): string => NUM.format(n);

/** What stands where a choice has its words: a route is taken by nobody. */
export const ROUTE_WORD = "goes on";

/** The chip tone an ending kind reads in, everywhere it is drawn (card tag, ribbon, endings list, banner). */
export const ENDING_TONE: Readonly<Record<EndingKind, "rose" | "emerald" | "neutral">> = { bad: "rose", good: "emerald", neutral: "neutral" };

/** A role id's spoken name; the narrator and a role the game does not declare keep their own words. */
export const NARRATOR_NAME = "Narrator";
