import type { Assign, Check, Flag, ScreenLive } from "./game.ts";
import type { Cond, Expr, FlagValue } from "./gameExpr.ts";
import { MECHANICS, type GameMechanics } from "./gameMechanics.ts";

// A CONDITION AND A WRITE IN PLAIN WORDS (spark game-engine WP-E), for the owner, who reads them and leaves changing them to the
// agent: `letter_opened = true` is "only if the letter is opened", `hale_suspicion > 2` "only if Hale's suspicion is above 2".
//
// The words come out of the flag's own name, so they are as good as it is: `_` parts the words, a role's id becomes its
// name, and a yes-or-no flag whose name ends or begins in a state (opened, stolen, alive) reads as a sentence. A name with
// no state in it ("has_key") is said as it stands, "has key: yes". A flag the game does not declare keeps its raw name:
// its condition never holds, and dressing it up would hide the slip.

/** What the words need of a game; `mechanics` only for a check's dice. */
export type WordsGame = { readonly flags: readonly Flag[]; readonly roles: readonly { readonly id: string; readonly name: string }[]; readonly mechanics?: GameMechanics | undefined };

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

/* ── the mechanics (spark game-mechanics WP-1) ─────────────────────────────── */

/** A flag by name as a score is said: "nerve", "Hale's suspicion". */
function named(g: WordsGame, name: string): string {
  const ws = wordsOf(name);
  return roleWord(g, ws[0] ?? "") === undefined ? ws.join(" ") : thing(g, ws);
}

/** "0 to 5", "at least 0", "at most 5"; undefined for a flag with no bounds. */
export function boundsWords(f: Pick<Flag, "min" | "max">): string | undefined {
  if (f.min !== undefined && f.max !== undefined) return `${f.min} to ${f.max}`;
  if (f.min !== undefined) return `at least ${f.min}`;
  return f.max === undefined ? undefined : `at most ${f.max}`;
}

/** A shown flag: "Suspicion, as lamps; up: “Hale's suspicion rises”"; undefined for one not shown. */
export function showWords(f: Pick<Flag, "show">): string | undefined {
  const sh = f.show;
  if (sh === undefined) return undefined;
  const notes = [...(sh.up === undefined ? [] : [`up: “${sh.up}”`]), ...(sh.down === undefined ? [] : [`down: “${sh.down}”`])];
  return [`${sh.label}, as ${sh.as}`, ...notes].join("; ");
}

/** A trust flag: "trust toward Latch"; undefined for one about no one. */
export const aboutWords = (g: WordsGame, f: Pick<Flag, "about">): string | undefined =>
  f.about === undefined ? undefined : `trust toward ${g.roles.find((r) => r.id === f.about)?.name ?? f.about}`;

/** "roll 2d6 + nerve against 8; on a fail: s-23, Hale's suspicion +1". The dice are the game's, else the default. */
export function checkWords(g: WordsGame, c: Check): string {
  const dice = g.mechanics?.checks?.dice ?? MECHANICS.checks.defaults.dice;
  const roll = c.stat === undefined ? `roll ${dice}` : `roll ${dice} + ${named(g, c.stat)}`;
  const fail = [c.fail.to, ...(c.fail.sets ?? []).map((a) => setWords(g, a))].join(", ");
  return `${roll} against ${c.target}; on a fail: ${fail}`;
}

/** "questioning Latch, up to 4 turns; 3 facts, 1 secret". */
export function liveWords(g: WordsGame, l: ScreenLive): string {
  const who = g.roles.find((r) => r.id === l.roleId)?.name ?? l.roleId;
  const secrets = l.facts.filter((f) => f.secret === true).length;
  const facts = `${l.facts.length} ${l.facts.length === 1 ? "fact" : "facts"}${secrets === 0 ? "" : `, ${secrets} secret`}`;
  return `questioning ${who}, up to ${l.turnsMax} ${l.turnsMax === 1 ? "turn" : "turns"}; ${facts}`;
}
