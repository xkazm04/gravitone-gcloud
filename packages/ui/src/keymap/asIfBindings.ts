// THE AS-IF PLAYER'S KEYS (/games/<slug>, the player over an audition or a revision; tiger games-making S1): X flips the running
// play between the game as it is and as if the change were kept, at the same position; O moves an audition to its next
// option. They live in the player's own mode, `gameplay`, and only while an as-if play is up (the `asif` fact).
//
// They join the app's one table when this module loads, for the reason auditionBindings.ts gives.
import { KEYMAP } from "./bindings.ts";
import { compile, type Binding, type Compiled } from "./keymap.ts";

export const ASIF_FACT = "asif";

export const asIf: readonly Binding[] = [
  { mode: "gameplay", keys: ["X"], verb: "flip", does: "before / after", when: ASIF_FACT },
  { mode: "gameplay", keys: ["O"], verb: "option", does: "next option", when: ASIF_FACT },
];

const held = (b: Binding): boolean => KEYMAP.rows.some((r) => r.binding.mode === b.mode && r.binding.verb === b.verb);
// A hot reload runs this module again over the same table.
(KEYMAP.rows as Compiled[]).push(...compile(asIf.filter((b) => !held(b))).rows);
