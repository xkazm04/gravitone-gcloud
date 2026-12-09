import type { Assign, Flag } from "./game.ts";
import type { Cond, CondOp, Expr } from "./gameExpr.ts";

// THE OWNER'S CONDITION PICKER, FINITE BECAUSE FLAGS ARE DECLARED (tiger C4). A flag is named once with its type, values and
// bounds, so what an owner can say of it is a short list: a yes-or-no flag is or is not, a number is above, below or equal to a
// value within its bounds, an enum is or is not one of its values. Rows join by all or by any. That is the whole picker.
//
// An expression deeper than that (a `not`, a group inside a group) reads in words (./gameWords.ts whenWords) and stays the
// agent's: the owner's acts refuse to rewrite it. Pure and free of zod, so the room's client reads it as the server's acts do.

export type Join = "all" | "any";
/** A condition as the picker holds it; `rows: []` is "always". */
export type Picked = { readonly join: Join; readonly rows: readonly Cond[] };

/** The picker's reading of a condition; null for one deeper than the picker says. */
export function pickedOf(x: Expr | undefined): Picked | null {
  if (x === undefined) return { join: "all", rows: [] };
  if ("flag" in x) return { join: "all", rows: [x] };
  if ("not" in x) return null;
  const join: Join = "all" in x ? "all" : "any";
  const parts = "all" in x ? x.all : x.any;
  const rows = parts.filter((y): y is Cond => "flag" in y);
  return rows.length === parts.length ? { join, rows } : null;
}

/** The condition a picker's rows say; undefined for none (always). */
export function exprOf(p: Picked): Expr | undefined {
  if (p.rows.length === 0) return undefined;
  if (p.rows.length === 1) return p.rows[0];
  return p.join === "all" ? { all: p.rows } : { any: p.rows };
}

/** What may be said of a flag: the ops the picker offers, by type. */
export const PICK_OPS: Readonly<Record<Flag["type"], readonly CondOp[]>> = { bool: ["eq"], int: ["gt", "lt", "eq"], enum: ["eq", "ne"] };

const inBounds = (f: Flag, n: number): boolean => Number.isInteger(n) && (f.min === undefined || n >= f.min) && (f.max === undefined || n <= f.max);

/** Why one row is not the picker's to say; undefined for one it is. A bool's "is not" is `eq false`. */
export function rowProblem(flags: readonly Flag[], c: Cond): string | undefined {
  const f = flags.find((x) => x.name === c.flag);
  if (f === undefined) return `${c.flag} is not a declared flag`;
  if (f.type === "bool") return (c.op === "eq" || c.op === "ne") && typeof c.value === "boolean" ? undefined : `${c.flag} is yes or no`;
  if (f.type === "int") {
    if (!PICK_OPS.int.includes(c.op) || typeof c.value !== "number") return `${c.flag} is a number: above, below or equal`;
    return inBounds(f, c.value) ? undefined : `${c.value} is outside ${c.flag}'s bounds`;
  }
  if (!PICK_OPS.enum.includes(c.op)) return `${c.flag} is or is not one of its values`;
  return typeof c.value === "string" && (f.values ?? []).includes(c.value) ? undefined : `${String(c.value)} is not one of ${c.flag}'s values`;
}

/** Why a condition is not the picker's; undefined when it is (absent is: always). */
export function pickProblem(flags: readonly Flag[], x: Expr | undefined): string | undefined {
  const p = pickedOf(x);
  if (p === null) return "a condition deeper than all or any of single comparisons is the agent's";
  for (const c of p.rows) {
    const no = rowProblem(flags, c);
    if (no !== undefined) return no;
  }
  return undefined;
}

/** Why one write is not one the owner may make from the declared flags; undefined for one that is. */
export function setProblem(flags: readonly Flag[], a: Assign): string | undefined {
  const f = flags.find((x) => x.name === a.flag);
  if (f === undefined) return `${a.flag} is not a declared flag`;
  if (f.type === "bool") return a.op === "set" && typeof a.value === "boolean" ? undefined : `${a.flag} is set yes or no`;
  if (f.type === "enum") return a.op === "set" && typeof a.value === "string" && (f.values ?? []).includes(a.value) ? undefined : `${a.flag} is set to one of its values`;
  if (typeof a.value !== "number" || !Number.isInteger(a.value)) return `${a.flag} takes a whole number`;
  return a.op === "add" || inBounds(f, a.value) ? undefined : `${a.value} is outside ${a.flag}'s bounds`;
}

/** The value a fresh row of a flag starts at: what the flag does not start the game with, so the row says something. */
export function freshRow(f: Flag): Cond {
  if (f.type === "bool") return { flag: f.name, op: "eq", value: f.initial !== true };
  if (f.type === "enum") return { flag: f.name, op: "eq", value: (f.values ?? []).find((v) => v !== f.initial) ?? String(f.initial) };
  const n = typeof f.initial === "number" ? f.initial : 0;
  return { flag: f.name, op: "gt", value: f.max !== undefined && n >= f.max ? f.max - 1 : n };
}

/** A fresh write of a flag: the bool turned, an enum's next value, a number +1. */
export function freshSet(f: Flag): Assign {
  if (f.type === "bool") return { flag: f.name, op: "set", value: f.initial !== true };
  if (f.type === "enum") return { flag: f.name, op: "set", value: (f.values ?? []).find((v) => v !== f.initial) ?? String(f.initial) };
  return { flag: f.name, op: "add", value: 1 };
}
