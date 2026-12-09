// THE KEYS THE GAME'S PLAYER HEARS, as a legend (@gt/player input/commands.ts hears them on its own box, so they are no part
// of the studio's keymap), and the studio's one beside them.
import { compile, type Keymap } from "@gt/ui/keymap/keymap";

const mode = "gameplay";
const row = (keys: string[], does: string) => ({ mode, keys, verb: does, does });

export const PLAY_KEYS: Keymap = compile([
  row(["⏎", "Space"], "take"),
  row(["←", "→"], "line"),
  row(["Esc"], "pause"),
  row(["A"], "auto"),
  row(["F"], "skip"),
  row(["H"], "hide"),
  row(["Q"], "quick save"),
  row(["D"], "owner"),
  row(["P"], "pin"),
]);
