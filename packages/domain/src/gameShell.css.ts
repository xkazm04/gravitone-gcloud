import { ok, type Result } from "./errors.ts";
import { ENDING_KINDS } from "./game.ts";
import { SHELL_MAX, SHELL_STATES, SHELL_TREE, SHELL_VARS, type ShellNode } from "./gameShell.ts";
import { cssRefusal as no, tokenizeCss, type CssToken } from "./gameShell.tokens.ts";

// THE DOOR A GENERATED STYLESHEET PASSES (the design: ./gameShell.ts). A model wrote it and a player's browser runs it, so it
// is read whole, and everything it may say is on a list here: what is not listed is refused by name, so a CSS feature
// shipped after this file was written is refused until someone reads it.
//
//   NOTHING IS FETCHED AND NOTHING RUNS: no function that takes an address is listed, and no at-rule that loads.
//   THE WORDS ARE THE ENGINE'S, so they can be read aloud and translated. A string may hold marks and no letter or digit,
//   wherever a string can come out on the page: `content`, a custom property read by one, a list marker, quotes. A string
//   is free only where it is never drawn: a face's name, grid areas, font features, the numbers of a path(). The
//   engine's two faces are strings too, so they are read only where a face goes.
//   A TYPO IS REFUSED, because a class that is not in the tree is a design that silently does nothing. So is a custom property
//   neither the engine nor the sheet sets: it would also inherit one of the studio's, and be gone in the game's own build.

const words = (s: string): readonly string[] => s.split(" ");

export const SHELL_AT_RULES = ["media", "container", "supports", "keyframes"] as const;
export const SHELL_FUNCTIONS: readonly string[] = [
  ...words("calc min max clamp round mod abs sign var"),
  ...words("color-mix rgb rgba hsl hsla oklch oklab"),
  ...words("linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient"),
  ...words("translate translateX translateY translateZ translate3d scale scaleX scaleY scaleZ scale3d rotate rotateX rotateY rotateZ rotate3d skew skewX skewY matrix matrix3d perspective"),
  ...words("blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia"),
  ...words("cubic-bezier steps linear repeat minmax fit-content inset circle ellipse polygon path"),
];
export const SHELL_SELECTOR_FUNCTIONS = ["is", "where", "not", "has", "nth-child", "nth-last-child", "nth-of-type"] as const;
export const SHELL_PSEUDO: readonly string[] = words("hover focus focus-visible focus-within active first-child last-child only-child first-of-type last-of-type only-of-type empty enabled disabled");
export const SHELL_PSEUDO_ELEMENTS = ["before", "after", "first-letter", "first-line"] as const;

const classesOf = (n: ShellNode): readonly string[] => [n.cls, ...(n.within ?? []).flatMap(classesOf)];
export const SHELL_CLASSES: readonly string[] = [...new Set([...classesOf(SHELL_TREE), "deco-1", "deco-2", "deco-3", "step"])];
/** Attribute -> the values it takes; undefined = it is there or it is not. */
export const SHELL_ATTRIBUTES: ReadonlyMap<string, readonly string[] | undefined> = new Map<string, readonly string[] | undefined>([
  ...[...Object.entries(SHELL_STATES.shell), ...Object.entries(SHELL_STATES.item)].map(([k, v]): [string, readonly string[] | undefined] => [k, typeof v === "string" ? undefined : v]),
  ["data-kind", ENDING_KINDS],
  ["data-on", undefined],
]);
const ENGINE_VARS = new Set<string>([...Object.keys(SHELL_VARS.shell), ...Object.keys(SHELL_VARS.item)]);

/** Where a string is a name or a setting and is never drawn. */
const NAMING = new Set(["font", "font-family", "grid", "grid-template", "grid-template-areas", "font-feature-settings", "font-variation-settings"]);
/** The engine's custom properties that hold a string, and the only places they are read. */
const FACES = new Set(["--display", "--body"]);
const FACE_READERS = new Set(["font", "font-family"]);
const PATH = /^[mlhvcsqtaze0-9\s.,+-]*$/i;
/** Markers that write no number: `decimal` would count in digits nobody can translate. */
const MARKERS = new Set(words("none disc circle square inside outside"));

/** ASCII only, as CSS compares names; the tokenizer has already refused any other letter. */
const low = (s: string): string => s.toLowerCase();
const FUNCTIONS = new Set(SHELL_FUNCTIONS.map(low));
const has = (xs: readonly string[], x: string): boolean => xs.includes(x);

/** A letter or a digit in any script, the ones drawn as symbols included: circled, squared, flags' letters, braille. */
const READS = /[\p{L}\p{N}\p{Alphabetic}\p{Regional_Indicator}\u{2801}-\u{28ff}]/u;
export const readsAsWords = (s: string): boolean => READS.test(s) || READS.test(s.normalize("NFKC"));

const DONE: Result<true> = ok(true);
type Tokens = readonly CssToken[];

/** Edits between two names, for the refusal of a misspelt one. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length] ?? 0;
}
/** The three nearest names, so a misspelt one is put right in one go. */
const nearest = (name: string, known: readonly string[], mark: string): string =>
  known
    .map((k) => ({ k, d: distance(low(name).slice(0, 40), k) }))
    .sort((a, b) => a.d - b.d || Number(b.k[0] === name[0]) - Number(a.k[0] === name[0]))
    .slice(0, 3)
    .map(({ k }) => `\`${mark}${k}\``)
    .join(", ");

const trim = (ts: Tokens): Tokens => {
  const from = ts.findIndex((t) => t.kind !== "ws");
  return from < 0 ? [] : ts.slice(from, ts.findLastIndex((t) => t.kind !== "ws") + 1);
};
const cut = (s: string): string => (s.length > 60 ? `${s.slice(0, 60)}...` : s);
const shown = (t: CssToken): string => cut(t.kind === "string" ? `"${t.text}"` : `${t.kind === "at" ? "@" : t.kind === "hash" ? "#" : ""}${t.text}${t.kind === "func" ? "(" : ""}`);
/** Punctuation, never a string that happens to hold the same character. */
const is = (t: CssToken | undefined, text: string): boolean => t?.kind === "punct" && t.text === text;
const opensBlock = (t: CssToken): boolean => t.kind === "open" && t.text === "{";
const semicolon = (t: CssToken): boolean => is(t, ";");

/** One sheet's tokens, and the readers over them. Every reader takes a range `[from, to)` of indexes. */
class Sheet {
  readonly ts: Tokens;
  /** The custom properties the sheet sets, and the first place it reads each one that is not the engine's. */
  readonly sets = new Set<string>();
  readonly reads = new Map<string, CssToken>();
  constructor(ts: Tokens) {
    this.ts = ts;
  }

  /** Rules in a block, or at the top. `inRule`: declarations are allowed here too (a style rule, or a condition in one). */
  rules(from: number, to: number, inRule: boolean): Result<true> {
    let i = from;
    while (i < to) {
      const t = this.ts[i];
      if (t === undefined) break;
      if (t.kind === "ws" || (inRule && semicolon(t))) {
        i += 1;
        continue;
      }
      // In a rule a name starts a declaration: a nested selector cannot start with one, because no element is selected by tag.
      if (inRule && t.kind === "ident") {
        const end = this.until(i, to, semicolon);
        const r = this.declaration(i, end);
        if (!r.ok) return r;
        i = end;
        continue;
      }
      const at = this.until(i, to, opensBlock);
      const semi = this.until(i, at, semicolon);
      const close = this.ts[at]?.end;
      if (t.kind === "at" && !has(SHELL_AT_RULES, low(t.text))) return no(t.line, `\`@${t.text}\` is not allowed; the at-rules are ${SHELL_AT_RULES.map((x) => `@${x}`).join(", ")}`);
      if (at >= to || semi < at || close === undefined) return no(t.line, `\`${shown(t)}\` starts a rule that has no block`);
      const r = t.kind === "at" ? this.atRule(t, i + 1, at, close, inRule) : this.styleRule(i, at, close, inRule);
      if (!r.ok) return r;
      i = close + 1;
    }
    return DONE;
  }

  /** The first index in the range, not inside a bracket opened in it, where `stop` holds; else `to`. */
  until(from: number, to: number, stop: (t: CssToken) => boolean): number {
    for (let i = from; i < to; i++) {
      const t = this.ts[i];
      if (t === undefined || stop(t)) return i;
      if (t.end !== undefined) i = t.end;
    }
    return to;
  }

  styleRule(from: number, at: number, close: number, nested: boolean): Result<true> {
    const s = this.selectors(from, at, nested);
    return s.ok ? this.rules(at + 1, close, true) : s;
  }

  atRule(t: CssToken, from: number, at: number, close: number, inRule: boolean): Result<true> {
    const prelude = trim(this.ts.slice(from, at));
    if (low(t.text) !== "keyframes") {
      for (const x of prelude) {
        if (x.kind === "func" && (low(x.text) === "var" || !FUNCTIONS.has(low(x.text)))) return no(x.line, `\`${x.text}()\` is not allowed in @${t.text}`);
        if (x.kind === "string" || x.kind === "at" || (x.kind === "open" && x.text !== "(") || (x.kind === "punct" && !":,>=/*+-".includes(x.text))) return no(x.line, `\`${shown(x)}\` is not allowed in the condition of @${t.text}`);
      }
      if (prelude.length === 0) return no(t.line, `\`@${t.text}\` has no condition`);
      return this.rules(at + 1, close, inRule);
    }
    if (inRule) return no(t.line, "`@keyframes` inside a rule; write it at the top of the sheet");
    if (prelude.length !== 1 || prelude[0]?.kind !== "ident") return no(t.line, "`@keyframes` takes one plain name");
    return this.frames(at + 1, close);
  }

  frames(from: number, to: number): Result<true> {
    let i = from;
    while (i < to) {
      const at = this.until(i, to, opensBlock);
      const steps = trim(this.ts.slice(i, at));
      const close = this.ts[at]?.end;
      const first = steps[0];
      if (first === undefined && at >= to) return DONE;
      const bad = steps.find((x) => !(x.kind === "ws" || is(x, ",") || (x.kind === "num" && x.text.endsWith("%")) || (x.kind === "ident" && has(["from", "to"], low(x.text)))));
      if (first === undefined || bad !== undefined || at >= to || close === undefined) return no((bad ?? first ?? this.ts[at])?.line ?? 1, `${bad === undefined ? "a step" : `\`${shown(bad)}\``} in @keyframes; a step is from, to or a percentage, with a block`);
      for (let d = at + 1; d < close; ) {
        const t = this.ts[d];
        if (t === undefined || t.kind === "ws" || semicolon(t)) {
          d += 1;
          continue;
        }
        if (t.kind !== "ident") return no(t.line, `\`${shown(t)}\` in a step of @keyframes; a step holds declarations only`);
        const end = this.until(d, close, semicolon);
        const r = this.declaration(d, end);
        if (!r.ok) return r;
        d = end;
      }
      i = close + 1;
    }
    return DONE;
  }

  /* ── selectors ─────────────────────────────────────────────────────────── */

  selectors(from: number, to: number, relative: boolean): Result<true> {
    for (let i = from; ; ) {
      const end = this.until(i, to, (x) => is(x, ","));
      const r = this.selector(i, end, relative);
      if (!r.ok) return r;
      if (end >= to) return DONE;
      i = end + 1;
    }
  }

  selector(from: number, to: number, relative: boolean): Result<true> {
    // `joined`: a combinator stands last, so the selector is not finished; a nested one or :has() may start with one.
    let joined = false;
    let parts = 0;
    for (let i = from; i < to; i++) {
      const t = this.ts[i];
      const next = i + 1 < to ? this.ts[i + 1] : undefined;
      if (t === undefined || t.kind === "ws") continue;
      if (t.kind === "punct" && ">+~".includes(t.text)) {
        if (joined || (parts === 0 && !relative)) return no(t.line, `\`${t.text}\` joins nothing`);
        joined = true;
        continue;
      }
      joined = false;
      parts += 1;
      // `&` is the rule around this one; at the top of a sheet it would be the shell's host.
      if (is(t, "*") || (relative && is(t, "&"))) continue;
      if (is(t, ".")) {
        if (next?.kind !== "ident") return no(t.line, "a `.` with no class after it");
        if (!has(SHELL_CLASSES, next.text)) return no(next.line, `the class \`.${next.text}\` is not in the tree; the nearest are ${nearest(next.text, SHELL_CLASSES, ".")}`);
        i += 1;
      } else if (t.kind === "open" && t.text === "[") {
        const r = this.attribute(t, this.ts.slice(i + 1, t.end).filter((x) => x.kind !== "ws"));
        if (!r.ok) return r;
        i = t.end ?? i;
      } else if (is(t, ":")) {
        const element = is(next, ":");
        const name = element ? this.ts[i + 2] : next;
        const at = element ? i + 2 : i + 1;
        if (name === undefined || at >= to || (name.kind !== "ident" && name.kind !== "func")) return no(t.line, "a `:` with no name after it");
        const r = this.pseudo(name, at, element);
        if (!r.ok) return r;
        i = name.end ?? at;
      } else return no(t.line, `\`${shown(t)}\` in a selector; select by the tree's classes (\`.shell\`) and data attributes, never by tag or id`);
    }
    const line = (this.ts[Math.min(from, this.ts.length - 1)] ?? { line: 1 }).line;
    return parts === 0 || joined ? no(line, "a selector with nothing in it, or ending on a combinator") : DONE;
  }

  attribute(open: CssToken, parts: Tokens): Result<true> {
    const [name, eq, value] = parts;
    if (name?.kind !== "ident") return no(open.line, "`[` with no attribute after it");
    const key = low(name.text);
    const values = SHELL_ATTRIBUTES.get(key);
    if (!SHELL_ATTRIBUTES.has(key)) return no(name.line, `the attribute \`${name.text}\` is not in the tree; the nearest are ${nearest(name.text, [...SHELL_ATTRIBUTES.keys()], "")}`);
    if (eq === undefined) return DONE;
    if (values === undefined) return no(name.line, `\`${key}\` is there or it is not; write \`[${key}]\``);
    if (parts.length !== 3 || !is(eq, "=") || value === undefined || (value.kind !== "ident" && value.kind !== "string")) return no(name.line, `\`${key}\` is matched whole: \`[${key}="${values[0] ?? ""}"]\``);
    return has(values, value.text) ? DONE : no(value.line, `\`${key}\` is never \`${value.text}\`; it is ${values.join(", ")}`);
  }

  pseudo(t: CssToken, at: number, element: boolean): Result<true> {
    const name = low(t.text);
    const full = `${element ? "::" : ":"}${t.text}${t.kind === "func" ? "()" : ""}`;
    if (t.kind === "ident" && (has(SHELL_PSEUDO_ELEMENTS, name) || (!element && has(SHELL_PSEUDO, name)))) return DONE;
    if (element || t.kind === "ident" || !has(SHELL_SELECTOR_FUNCTIONS, name)) {
      const may = element ? SHELL_PSEUDO_ELEMENTS.map((x) => `::${x}`) : [...SHELL_PSEUDO.map((x) => `:${x}`), ...SHELL_SELECTOR_FUNCTIONS.map((x) => `:${x}()`)];
      return no(t.line, `\`${full}\` is not allowed; a selector may use ${may.join(", ")}`);
    }
    const end = t.end ?? at;
    if (!name.startsWith("nth-")) return this.selectors(at + 1, end, name === "has");
    const of = this.until(at + 1, end, (x) => x.kind === "ident" && low(x.text) === "of");
    const step = this.ts.slice(at + 1, of).map((x) => x.text).join("").trim();
    if (!/^(?:even|odd|[+-]?\d+|[+-]?\d*n(?: ?[+-] ?\d+)?)$/i.test(step)) return no(t.line, `\`${full}\` takes even, odd, a number or a step like 2n+1, not \`${cut(step)}\``);
    return of < end ? this.selectors(of + 1, end, false) : DONE;
  }

  /* ── declarations ──────────────────────────────────────────────────────── */

  declaration(from: number, to: number): Result<true> {
    const name = this.ts[from];
    if (name === undefined) return DONE;
    const own = name.text.startsWith("--");
    const prop = own ? name.text : low(name.text);
    const rest = trim(this.ts.slice(from + 1, to));
    if (!is(rest[0], ":")) return no(name.line, `\`${name.text}\` is neither a declaration (name: value;) nor a selector of the tree's classes`);
    if (ENGINE_VARS.has(prop)) return no(name.line, `\`${prop}\` is set by the engine; read it with var(${prop}) and name your own property something else`);
    if (own) this.sets.add(prop);
    const value = trim(rest.slice(1));
    // The token that closes the path() being read: its string is the path's commands and numbers.
    let path: CssToken | undefined;
    for (const [i, t] of value.entries()) {
      if (t === path) path = undefined;
      if (t.kind === "func" && low(t.text) === "path") path = this.ts[t.end ?? -1];
      if (path !== undefined && t.kind === "string" && PATH.test(t.text)) continue;
      const r = this.valuePart(t, value.slice(i + 1), prop);
      if (!r.ok) return r;
    }
    const last = value.findIndex((t) => is(t, "!"));
    return this.drawn(prop, name, trim(last < 0 ? value : value.slice(0, last)));
  }

  valuePart(t: CssToken, after: Tokens, prop: string): Result<true> {
    if (opensBlock(t)) return no(t.line, `a block inside the value of \`${prop}\`; is a \`;\` or a \`}\` missing above it`);
    if (t.kind === "at") return no(t.line, `\`@${t.text}\` inside the value of \`${prop}\``);
    if (is(t, "!")) {
      const word = trim(after);
      return word.length === 1 && word[0]?.kind === "ident" && low(word[0].text) === "important" ? DONE : no(t.line, `\`!\` in the value of \`${prop}\` that is not a closing !important`);
    }
    if (t.kind === "punct" && !",/+-*".includes(t.text)) return no(t.line, `\`${t.text}\` in the value of \`${prop}\`; is a \`;\` missing before it`);
    if (t.kind === "string") return NAMING.has(prop) || !readsAsWords(t.text) ? DONE : no(t.line, `the string ${shown(t)} in \`${prop}\` has a letter or a digit; words are the engine's, a shell draws marks`);
    if (t.kind !== "func") return DONE;
    const fn = low(t.text);
    if (!FUNCTIONS.has(fn)) return no(t.line, `\`${t.text}()\` is not allowed; the functions are ${SHELL_FUNCTIONS.join(", ")}`);
    if (fn === "var") {
      const read = trim(after)[0];
      if (read?.kind !== "ident" || !read.text.startsWith("--")) return no(t.line, "`var()` takes the name of a custom property");
      if (FACES.has(read.text) && !FACE_READERS.has(prop)) return no(t.line, `\`var(${read.text})\` in \`${prop}\`; a face is read only in font-family or font`);
      if (!ENGINE_VARS.has(read.text) && !this.reads.has(read.text)) this.reads.set(read.text, read);
    }
    return DONE;
  }

  /** The properties that put something to read on the page take a short list of values. */
  drawn(prop: string, name: CssToken, value: Tokens): Result<true> {
    const [only] = value;
    if (prop === "content") {
      const whole = only !== undefined && (value.length === 1 || (only.kind === "func" && this.ts[only.end ?? -1] === value.at(-1)));
      const may = whole && (only.kind === "string" || (only.kind === "ident" && has(["none", "normal"], low(only.text))) || (only.kind === "func" && low(only.text) === "var"));
      return may ? DONE : no(name.line, `\`content\` is an empty string, none, normal, or one string of marks, not \`${cut(value.map(shown).join(""))}\``);
    }
    if (prop === "list-style" || prop === "list-style-type") {
      const bad = value.find((t) => !(t.kind === "ws" || t.kind === "string" || (t.kind === "ident" && MARKERS.has(low(t.text)))));
      return bad === undefined ? DONE : no(bad.line, `\`${shown(bad)}\` in \`${prop}\`; a marker is ${[...MARKERS].join(", ")} or one string of marks`);
    }
    return DONE;
  }
}

/** The stylesheet as it came, or the first thing in it a shell may not say: its line, what was found, what may stand there. */
export function checkShellCss(css: string): Result<string> {
  if (css.length > SHELL_MAX.css) return no(css.slice(0, SHELL_MAX.css).split("\n").length, `the sheet runs past ${SHELL_MAX.css} characters (${css.length})`);
  const ts = tokenizeCss(css);
  if (!ts.ok) return ts;
  const sheet = new Sheet(ts.value);
  const r = sheet.rules(0, ts.value.length, false);
  if (!r.ok) return r;
  // Last, because a property may be read above the rule that sets it.
  for (const [name, t] of sheet.reads) if (!sheet.sets.has(name)) return no(t.line, `\`var(${cut(name)})\` reads a property neither the engine nor this sheet sets; the nearest are ${nearest(name, [...ENGINE_VARS, ...sheet.sets], "")}`);
  return ok(css);
}
