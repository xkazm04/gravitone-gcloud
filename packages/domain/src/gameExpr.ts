// CONDITIONS OVER A GAME'S FLAGS (spark game-engine E1-1). One comparison (`Cond`) is itself an expression, so every
// `when` written before this still reads; `all`, `any` and `not` compose them. Typed data, never a string to evaluate:
// the validator reads every flag a condition names, and the state search knows which flags can still matter.

export type FlagValue = boolean | number | string;

export const COND_OPS = ["eq", "ne", "gt", "lt"] as const;
export type CondOp = (typeof COND_OPS)[number];

export type Cond = { readonly flag: string; readonly op: CondOp; readonly value: FlagValue };
export type Expr = Cond | { readonly all: readonly Expr[] } | { readonly any: readonly Expr[] } | { readonly not: Expr };

/** What the door holds an expression to: a lone comparison is depth 1. */
export const EXPR_MAX = { depth: 4, leaves: 16 } as const;

/** The value of every flag at one moment of a play-through. */
export type FlagState = Readonly<Record<string, FlagValue>>;

/** Every comparison of an expression, left to right. */
export function leavesOf(x: Expr | undefined): readonly Cond[] {
  if (x === undefined) return [];
  if ("flag" in x) return [x];
  if ("not" in x) return leavesOf(x.not);
  return ("all" in x ? x.all : x.any).flatMap(leavesOf);
}

export function depthOf(x: Expr): number {
  if ("flag" in x) return 1;
  if ("not" in x) return 1 + depthOf(x.not);
  return 1 + Math.max(0, ...("all" in x ? x.all : x.any).map(depthOf));
}

function condHolds(c: Cond, state: FlagState): boolean {
  if (!Object.hasOwn(state, c.flag)) return false;
  const v = state[c.flag];
  switch (c.op) {
    case "eq":
      return v === c.value;
    case "ne":
      return v !== c.value;
    case "gt":
      return typeof v === "number" && typeof c.value === "number" && v > c.value;
    case "lt":
      return typeof v === "number" && typeof c.value === "number" && v < c.value;
  }
}

/** Whether an expression holds under a state; an absent one always does. */
export function holds(x: Expr | undefined, state: FlagState): boolean {
  if (x === undefined) return true;
  if ("flag" in x) return condHolds(x, state);
  if ("not" in x) return !holds(x.not, state);
  return "all" in x ? x.all.every((y) => holds(y, state)) : x.any.some((y) => holds(y, state));
}
