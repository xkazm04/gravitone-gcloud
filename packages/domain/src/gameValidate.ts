import type { Game } from "./game.ts";

// THE GRAPH'S PLAYABILITY, STRUCTURALLY (registry branching-narrative-graph-validation). Cheap, total, run on every
// save; it never entitles anyone to say the graph is playable - state findings (a guard no reachable state can
// satisfy) are a second altitude this file does not claim. Pure: no I/O.

export const FINDING_KINDS = [
  "orphan", // not reachable forward from `start`
  "ending-unreachable", // a declared ending no path from `start` reaches
  "leads-nowhere", // reachable, but no ending is reachable from it
  "dead-end", // a terminal (no choices) that is not a declared ending
  "missing-target", // a choice to a screen id that does not exist
  "flag-undeclared", // a cond or assign names a flag not in `flags`
  "flag-read-before-write", // read on a path where it may still hold only its initial value and no write reaches it
  "flag-out-of-domain", // a value outside the flag's type or enum set
  "flag-singleton", // a flag name used exactly once across the graph: almost always a misspelling
  "false-choice", // two choices on one screen with the same target and the same assignments
  "over-budget", // a text field past its GAME_MAX budget
  "unknown-role", // a line or roleIds entry naming no role (NARRATOR excepted)
  "unknown-location",
] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

export type Finding = {
  readonly kind: FindingKind;
  /** The screen it sits on; absent for a graph-wide finding (a flag). */
  readonly screenId?: string;
  /** The choice, line or flag it names. */
  readonly at?: string;
  /** One sentence, the work's subject: "s-14 reads `trust` before any path writes it". */
  readonly message: string;
};

/** WP0 stub: WP1 fills it. The signature is the contract. */
export function validateGame(_g: Game): readonly Finding[] {
  return [];
}
