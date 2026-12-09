import type { Assign, Flag } from "./game.ts";
import type { Cond, Expr, FlagValue } from "./gameExpr.ts";

// A CONDITION AND A WRITE IN PLAIN WORDS (spark game-engine WP-E), for the owner, who reads them and leaves changing them to the
// agent: `letter_opened = true` is "only if the letter is opened", `hale_suspicion > 2` "only if Hale's suspicion is above 2".
//
// The words come out of the flag's own name, so they are as good as it is: `_` parts the words, a role's id becomes its
// name, and a yes-or-no flag whose name ends or begins in a state (opened, stolen, alive) reads as a sentence. A name with
// no state in it ("has_key") is said as it stands, "has key: yes". A flag the game does not declare keeps its raw name:
// its condition never holds, and dressing it up would hide the slip.

/** What the words need of a game. */
export type WordsGame = { readonly flags: readonly Flag[]; readonly roles: readonly { readonly id: string; readonly name: string }[] };

const STATES = new Set(["alive", "asleep", "awake", "away", "broken", "broke", "burnt", "closed", "cut", "dead", "done", "drunk", "free", "frozen", "full", "gone", "hidden", "hurt", "known", "lit", "lost", "met", "missing", "open", "paid", "safe", "set", "shut", "sick", "sold", "spent", "stolen", "taken", "torn", "true", "wet", "won", "written", "wrong", "present", "absent", "empty", "ready", "found", "told", "seen", "held", "left", "sent", "caught", "given", "chosen", "sworn", "bound"]);
/** -ed words that are things. */
const THINGS = new Set(["bed", "seed", "deed", "need", "shed", "reed", "weed", "feed", "speed", "creed", "greed", "breed", "steed", "sled"]);
const isState = (w: string | undefined): boolean => w !== undefined && (STATES.has(w) || (/..ed$/.test(w) && !THINGS.has(w)));

/** "hale" as the story says it: the part of "Inspector Hale" the id names, else the whole name. */
function roleWord(g: WordsGame, w: string): string | undefined {
  const name = g.roles.find((r) => r.id === w)?.name;
  return name?.split(/\s+/).find((x) => x.toLowerCase() === w) ?? name;
}

/** Words as a thing: "the letter", "Pip", "Hale's suspicion". */
function thing(g: WordsGame, ws: readonly string[]): string {
  const [first = "", ...rest] = ws;
  const who = roleWord(g, first);
  const tail = rest.map((w) => roleWord(g, w) ?? w).join(" ");
  if (who === undefined) return `the ${[first, tail].filter((x) => x !== "").join(" ")}`;
  return tail === "" ? who : `${who}'s ${tail}`;
}

const wordsOf = (name: string): readonly string[] => name.split(/[_-]+/).filter((w) => w !== "");
const spoken = (g: WordsGame, v: FlagValue): string => (typeof v === "string" ? (roleWord(g, v) ?? v.replace(/[_-]+/g, " ")) : typeof v === "boolean" ? (v ? "yes" : "no") : String(v));

/** A yes-or-no flag at a value. */
function yesNo(g: WordsGame, name: string, on: boolean): string {
  const ws = wordsOf(name);
  const not = on ? "" : "not ";
  if (ws.length === 1) return isState(ws[0]) ? `${not}${ws[0] ?? ""}` : `${name}: ${on ? "yes" : "no"}`;
  if (isState(ws.at(-1))) return `${thing(g, ws.slice(0, -1))} is ${not}${ws.at(-1) ?? ""}`;
  if (isState(ws[0])) return `${thing(g, ws.slice(1))} is ${not}${ws[0] ?? ""}`;
  return `${ws.map((w) => roleWord(g, w) ?? w).join(" ")}: ${on ? "yes" : "no"}`;
}

const SIGNS: Readonly<Record<Cond["op"], string>> = { eq: "=", ne: "≠", gt: ">", lt: "<" };
const IS: Readonly<Record<Cond["op"], readonly [string, string]>> = { eq: ["is", "is not"], ne: ["is not", "is"], gt: ["is above", "is not above"], lt: ["is below", "is not below"] };

function leaf(g: WordsGame, c: Cond, not: boolean): string {
  const f = g.flags.find((x) => x.name === c.flag);
  if (f === undefined) return `${not ? "not " : ""}${c.flag} ${SIGNS[c.op]} ${String(c.value)}`;
  if (f.type === "bool" && typeof c.value === "boolean" && (c.op === "eq" || c.op === "ne")) return yesNo(g, c.flag, (c.value === (c.op === "eq")) !== not);
  return `${thing(g, wordsOf(c.flag))} ${IS[c.op][not ? 1 : 0]} ${spoken(g, c.value)}`;
}

/** An expression in words. A "not" is carried inward, so a reader never has to turn a bracket around. */
function said(g: WordsGame, x: Expr, not: boolean, inner: boolean): string {
  if ("flag" in x) return leaf(g, x, not);
  if ("not" in x) return said(g, x.not, !not, inner);
  const all = "all" in x;
  const parts = all ? x.all : x.any;
  const t = parts.map((y) => said(g, y, not, parts.length > 1)).join(all !== not ? " and " : " or ");
  return inner && parts.length > 1 ? `(${t})` : t;
}

/** "only if the letter is opened and Latch is not trusted" */
export const whenWords = (g: WordsGame, x: Expr): string => `only if ${said(g, x, false, false)}`;

/** One write: "the fire is set", "Hale's suspicion +1", "the informant is Latch". */
export function setWords(g: WordsGame, a: Assign): string {
  const f = g.flags.find((x) => x.name === a.flag);
  const add = a.op === "add" && typeof a.value === "number" ? `${a.value >= 0 ? "+" : "−"}${Math.abs(a.value)}` : undefined;
  if (f === undefined) return add === undefined ? `${a.flag} = ${String(a.value)}` : `${a.flag} ${add}`;
  if (add !== undefined) return `${thing(g, wordsOf(a.flag))} ${add}`;
  return leaf(g, { flag: a.flag, op: "eq", value: a.value }, false);
}
