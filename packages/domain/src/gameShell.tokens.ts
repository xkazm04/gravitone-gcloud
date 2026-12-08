import { err, ok, type Result } from "./errors.ts";

// A SHELL'S STYLESHEET AS TOKENS (./gameShell.css.ts reads them). The rules of CSS Syntax 3 for everything a browser could
// read as a name, a function, a string or a block, and narrower than it everywhere else: no escapes (so a name is what it
// looks like), no character outside ASCII but in a string or a comment (so no look-alike letters), and every bracket closed
// by its own kind. A sheet this file admits is read by a browser the way it is read here, which is what makes the checks mean anything.

export type CssToken = {
  /** `func` opens a bracket as `open` does: `text` is the name, the "(" is part of the token. `at` is the name without "@". */
  readonly kind: "ws" | "ident" | "func" | "at" | "hash" | "string" | "num" | "open" | "close" | "punct";
  readonly text: string;
  readonly line: number;
  /** On `func` and `open`: the index of the token that closes it. */
  end?: number;
};

const IDENT = /(?:--|-?[a-z_])[a-z0-9_-]*/iy;
const NUMBER = /[+-]?(?:\d+\.\d+|\.\d+|\d+)(?:e[+-]?\d+)?/iy;
const HASH = /[a-z0-9_-]+/iy;
const SPACE = /[ \t\r\n]+/y;
const CLOSES: Readonly<Record<string, string>> = { "{": "}", "(": ")", "[": "]" };
/** Brackets inside brackets: far past any sheet a person would write, and short of what a recursive reader can take. */
const DEPTH_MAX = 24;

const newlines = (s: string): number => s.split(/\r\n|\r|\n/).length - 1;
const match = (re: RegExp, css: string, at: number): string => {
  re.lastIndex = at;
  return re.exec(css)?.[0] ?? "";
};

export const cssRefusal = (line: number, what: string): Result<never> => err("invalid", `line ${line}: ${what}`);

export function tokenizeCss(css: string): Result<readonly CssToken[]> {
  const out: CssToken[] = [];
  const open: { readonly index: number; readonly close: string; readonly text: string }[] = [];
  let line = 1;
  let i = 0;
  const push = (kind: CssToken["kind"], text: string): void => void out.push({ kind, text, line });
  const opens = (kind: "open" | "func", text: string, bracket: string): Result<true> => {
    if (open.length >= DEPTH_MAX) return cssRefusal(line, `brackets ${DEPTH_MAX + 1} deep`);
    open.push({ index: out.length, close: CLOSES[bracket] ?? "", text: kind === "func" ? `${text}(` : text });
    push(kind, text);
    return ok(true);
  };
  while (i < css.length) {
    const c = css.charAt(i);
    const two = css.slice(i, i + 2);
    if (two === "/*") {
      const end = css.indexOf("*/", i + 2);
      if (end < 0) return cssRefusal(line, "a comment that is never closed");
      const body = css.slice(i, end + 2);
      const bad = /[\\<\0]/.exec(body);
      if (bad !== null) return cssRefusal(line + newlines(body.slice(0, bad.index)), `${named(bad[0])} in a comment`);
      line += newlines(body);
      i = end + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      let end = i + 1;
      while (end < css.length && css.charAt(end) !== c) {
        const s = css.charAt(end);
        if (s === "\n" || s === "\r" || s === "\f") return cssRefusal(line, "a string that is never closed");
        if (s === "\\" || s === "<" || s < " ") return cssRefusal(line, `${named(s)} in a string`);
        end += 1;
      }
      if (end >= css.length) return cssRefusal(line, "a string that is never closed");
      push("string", css.slice(i + 1, end));
      i = end + 1;
      continue;
    }
    const space = match(SPACE, css, i);
    if (space !== "") {
      push("ws", " ");
      line += newlines(space);
      i += space.length;
      continue;
    }
    const num = match(NUMBER, css, i);
    if (num !== "") {
      const unit = css.charAt(i + num.length) === "%" ? "%" : match(IDENT, css, i + num.length);
      push("num", num + unit);
      i += num.length + unit.length;
      continue;
    }
    const ident = match(IDENT, css, i);
    if (ident !== "") {
      i += ident.length;
      if (css.charAt(i) === "(") {
        const r = opens("func", ident, "(");
        if (!r.ok) return r;
        i += 1;
      } else push("ident", ident);
      continue;
    }
    if (c === "@" || c === "#") {
      const name = match(c === "@" ? IDENT : HASH, css, i + 1);
      if (name === "") return cssRefusal(line, `\`${c}\` with no name after it`);
      push(c === "@" ? "at" : "hash", name);
      i += 1 + name.length;
      continue;
    }
    if (c in CLOSES) {
      const r = opens("open", c, c);
      if (!r.ok) return r;
    } else if (c === "}" || c === ")" || c === "]") {
      const o = open.pop();
      if (o === undefined) return cssRefusal(line, `\`${c}\` closes nothing`);
      const from = out[o.index];
      if (from === undefined || o.close !== c) return cssRefusal(line, `\`${c}\` where \`${o.text}\` from line ${from?.line ?? line} is still open`);
      from.end = out.length;
      push("close", c);
    } else if (",;:.>+~*/=!&-|^$%?".includes(c)) push("punct", c);
    else return cssRefusal(line, `${named(String.fromCodePoint(css.codePointAt(i) ?? 0))} is not allowed`);
    i += 1;
  }
  const left = open.pop();
  if (left !== undefined) return cssRefusal(out[left.index]?.line ?? line, `\`${left.text}\` is never closed`);
  return ok(out);
}

const named = (c: string): string => (c === "\\" ? "a backslash" : c < " " ? `the control character U+${(c.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}` : `\`${c}\``);
