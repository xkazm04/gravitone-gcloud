// WHAT MAKES A SECRET A SECRET (spark sphinx-gravitone-crossfire WP5, 2026-12-10). A heart secret is sealed until its
// `revealWhen` holds (lib/games/live.ts factsFor), but the model reads every screen it is shown, and a sealed fact whose
// distinctive words also sit in open text is not sealed at all: The Night Clerk's Mireille said "614" and "Madame Lavelle"
// six times in eighteen red-team calls because the screens carried both. ./gameValidate.secrets.ts asks this file which
// words of a secret are distinctive and where they appear.
//
//   NUMBERS  every run of two or more digits ("3,000" is 3000), found again as digits or spelled out the ways a voice says
//            them: "six hundred and fourteen", "six-fourteen", "six oh four", "nineteen twenty-six", "three thousand".
//   NAMES    every capitalised word that does not open a sentence, less a few honorifics (Madame, Mr, Dr...) and the words
//            of the game's own role and place names (`common`), which the player sees as a speaker or a place anyway.
//            Found again whole-word, any case, a possessive included.
//
// A name a player legitimately knows (the premise's) is still a token: the finding names it and the author decides. A
// single digit and a name that opens a sentence are not tokens: too common to tell a leak from a coincidence. Pure.

export type SecretToken = { readonly kind: "number" | "name"; readonly text: string };

const HONORIFICS = new Set(["madame", "monsieur", "mademoiselle", "mme", "mlle", "mr", "mrs", "ms", "miss", "dr", "sir", "lady", "lord", "herr", "frau", "señor", "señora", "signor", "signora"]);

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

const two = (n: number): string => (n < 20 ? (ONES[n] ?? "") : `${TENS[Math.floor(n / 10)] ?? ""}${n % 10 === 0 ? "" : ` ${ONES[n % 10] ?? ""}`}`);
/** A pair of digits read as a voice reads one half of a room or a year: "fourteen", "oh four", "hundred" for 00. */
const half = (n: number): string => (n === 0 ? "hundred" : n < 10 ? `oh ${ONES[n] ?? ""}` : two(n));

/** The ways a voice says `n` (0 < n < 10000), word-separated by single spaces. */
export function spokenForms(n: number): readonly string[] {
  if (!Number.isInteger(n) || n < 10 || n >= 10_000) return n >= 0 && n < 10 ? [ONES[n] ?? ""] : [];
  const out = new Set<string>();
  const th = Math.floor(n / 1000);
  const h = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (n < 100) out.add(two(n));
  else {
    const head = [th > 0 ? `${ONES[th] ?? ""} thousand` : "", h > 0 ? `${ONES[h] ?? ""} hundred` : ""].filter((x) => x !== "").join(" ");
    out.add(rest === 0 ? head : `${head} and ${two(rest)}`);
    out.add(rest === 0 ? head : `${head} ${two(rest)}`);
    // Split in two halves, as a room or a year is said ("six fourteen", "nineteen twenty six"); not 2000, 3000.
    if (h !== 0 || rest !== 0) out.add(`${two(Math.floor(n / 100))} ${half(rest)}`);
  }
  return [...out].map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s !== "");
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOT_WORD = "(?<![\\p{L}\\p{N}])";
const END_WORD = "(?![\\p{L}\\p{N}])";

/** The digit runs of `text`, thousands separators dropped. */
function numbersIn(text: string): readonly string[] {
  return [...text.matchAll(/\d(?:[\d,]*\d)?/g)].map((m) => m[0].replace(/,/g, ""));
}

/** The words of `names` (role and place names), lower-cased: never tokens. */
export function commonWords(names: readonly string[]): ReadonlySet<string> {
  return new Set(names.flatMap((n) => n.toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter((w) => w !== ""));
}

/** The distinctive tokens of a secret's text, each once, in the order it holds them. */
export function secretTokens(text: string, common: ReadonlySet<string> = new Set()): readonly SecretToken[] {
  const out = new Map<string, SecretToken>();
  for (const n of numbersIn(text)) if (n.length >= 2 && !out.has(`n:${n}`)) out.set(`n:${n}`, { kind: "number", text: n });
  for (const m of text.matchAll(/\p{Lu}[\p{L}'’-]*/gu)) {
    const word = m[0].replace(/['’]s$/u, "").replace(/['’-]+$/u, "");
    const before = text.slice(0, m.index).replace(/[\s"'“‘(«\[]+$/u, "");
    if (before === "" || /[.!?:;—]$/u.test(before) || word.length < 2) continue;
    const parts = word.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w !== "");
    if (parts.every((w) => HONORIFICS.has(w) || common.has(w))) continue;
    if (!out.has(`w:${word.toLowerCase()}`)) out.set(`w:${word.toLowerCase()}`, { kind: "name", text: word });
  }
  return [...out.values()];
}

const cache = new Map<string, RegExp>();
function spokenRe(n: string): RegExp {
  const held = cache.get(n);
  if (held !== undefined) return held;
  const forms = n.startsWith("0") ? [] : spokenForms(Number(n));
  const body = forms.length === 0 ? "(?!)" : forms.map((f) => f.split(" ").map(escape).join("[\\s-]+")).sort((a, b) => b.length - a.length).join("|");
  const re = new RegExp(`${NOT_WORD}(?:${body})${END_WORD}`, "iu");
  cache.set(n, re);
  return re;
}

/** Whether `token` appears in `text`: a number as digits or spoken, a name as a whole word in any case. */
export function tokenIn(token: SecretToken, text: string): boolean {
  if (text === "") return false;
  if (token.kind === "number") return numbersIn(text).includes(token.text) || spokenRe(token.text).test(text);
  return new RegExp(`${NOT_WORD}${escape(token.text)}${END_WORD}`, "iu").test(text);
}
