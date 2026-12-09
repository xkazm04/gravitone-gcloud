// THE WAYS DESK'S KEYS (/games/<slug>, over the room; tiger C4): the screen walked left and right, its ways and lines up and down,
// and the edit in hand kept once its as-if check has come back.
//
// They join the app's one table when the desk's code loads (the desk is a lazy chunk), and not in bindings.ts, for the reason
// auditionBindings.ts gives. The row that opens the desk from the room lives with the room's other late keys (revisionsBindings.ts), so
// the room's first load carries none of this.
import { KEYMAP } from "./bindings.ts";
import { compile, type Binding, type Compiled } from "./keymap.ts";

export const WAYS = "ways";

export const ways: readonly Binding[] = [
  { mode: WAYS, keys: ["←", "→"], verb: "screen", does: "screen", repeat: true },
  { mode: WAYS, keys: ["↑", "↓"], verb: "row", does: "way or line", repeat: true },
  { mode: WAYS, keys: ["K"], verb: "keep", does: "keep", when: "ready" },
  { mode: WAYS, keys: ["A"], verb: "add", does: "add a way" },
  { mode: WAYS, keys: ["S"], verb: "split", does: "own copy of the join", when: "join" },
  { mode: WAYS, keys: ["D"], verb: "drop", does: "drop the way", when: "way" },
  { mode: WAYS, keys: ["B"], verb: "back", does: "hand back", when: "owned" },
];

const held = (b: Binding): boolean => KEYMAP.rows.some((r) => r.binding.mode === b.mode && r.binding.verb === b.verb);
// A hot reload runs this module again over the same table.
(KEYMAP.rows as Compiled[]).push(...compile(ways.filter((b) => !held(b))).rows);
