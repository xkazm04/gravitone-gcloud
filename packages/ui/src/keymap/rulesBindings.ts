// THE RULES DESK'S KEYS (/games/<slug>, over the room; spark game-mechanics WP-5): the mechanics walked up and down, the one in
// hand switched with Space, and a digit takes a preset whole.
//
// They join the app's one table when the desk's code loads, and not in bindings.ts, for the reason auditionBindings.ts
// gives (stagingBindings.ts is the same shape). Two rows open the desk from modes that table already holds.
import { KEYMAP } from "./bindings.ts";
import { compile, type Binding, type Compiled } from "./keymap.ts";

export const RULES = "rules";

export const rules: readonly Binding[] = [
  { mode: "games", keys: ["R"], verb: "rules", does: "rules" },
  { mode: "gamepage", keys: ["R"], verb: "rules", does: "rules" },
  { mode: RULES, keys: ["↑", "↓"], verb: "row", does: "mechanic", repeat: true },
  { mode: RULES, keys: ["Space"], verb: "switch", does: "on / off" },
  { mode: RULES, keys: ["1", "2", "3", "4", "5", "6", "7", "8", "9"], verb: "preset", does: "preset" },
];

const held = (b: Binding): boolean => KEYMAP.rows.some((r) => r.binding.mode === b.mode && r.binding.verb === b.verb);
// A hot reload runs this module again over the same table.
(KEYMAP.rows as Compiled[]).push(...compile(rules.filter((b) => !held(b))).rows);
