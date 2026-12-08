// THE STAGING DESK'S KEYS (/games/<slug>, over the room): the act is walked left and right, a screen's staging up and down, and a
// digit takes the value under it, so a screen is staged without leaving the row of digits and the arrows.
//
// They join the app's one table when the room's code loads, and not in bindings.ts, for the reason auditionBindings.ts
// gives. Two rows open the desk from modes that table already holds, so a row is told apart by its mode and verb.
import { KEYMAP } from "./bindings.ts";
import { compile, type Binding, type Compiled } from "./keymap.ts";

export const STAGING = "staging";

export const staging: readonly Binding[] = [
  { mode: "games", keys: ["T"], verb: "stage", does: "stage" },
  { mode: "gamepage", keys: ["T"], verb: "stage", does: "stage" },
  { mode: STAGING, keys: ["←", "→"], verb: "screen", does: "screen", repeat: true },
  { mode: STAGING, keys: ["↑", "↓"], verb: "row", does: "row", repeat: true },
  { mode: STAGING, keys: ["1", "2", "3", "4", "5", "6", "7", "8", "9"], verb: "set", does: "set" },
  { mode: STAGING, keys: ["0"], verb: "clear", does: "none of its own" },
  { mode: STAGING, keys: ["L"], verb: "line", does: "next line" },
  { mode: STAGING, keys: ["Space"], verb: "again", does: "play the way in" },
  { mode: STAGING, keys: ["B"], verb: "back", does: "hand back", when: "owned" },
  { mode: STAGING, keys: ["T"], verb: "tracks", does: "tracks" },
];

const held = (b: Binding): boolean => KEYMAP.rows.some((r) => r.binding.mode === b.mode && r.binding.verb === b.verb);
// A hot reload runs this module again over the same table.
(KEYMAP.rows as Compiled[]).push(...compile(staging.filter((b) => !held(b))).rows);
