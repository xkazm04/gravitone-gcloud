// THE CASTING BOARD'S KEYS (components/audition): the voices are the rows and the lines the columns, so ↓ is the next
// voice on the SAME line and it plays at once - the comparison a casting is made of.
//
// `judge` and `pick` are facts of the round on the board: an earlier or another device's round may only be heard.
//
// They join the app's one table when the board's own code loads, and not in bindings.ts: every page downloads that
// file, the board opens on two of them, and /audio's first load is at its ceiling. The table is the same object the
// dispatcher, the caps and the key sheet read, so nothing else knows these rows came later; keymap-audition.test.ts
// runs the conflict check over the table with them in it.
import { KEYMAP } from "./bindings.ts";
import { compile, type Binding, type Compiled, type Keymap } from "./keymap.ts";

export const AUDITION = "audition";
/** The words field's name to the keymap. */
export const AUDITION_WORDS = "audition-words";

export const audition: readonly Binding[] = [
  { mode: AUDITION, keys: ["↑", "↓"], verb: "voice", does: "voice, same line" },
  { mode: AUDITION, keys: ["←", "→"], verb: "line", does: "line, same voice" },
  { mode: AUDITION, keys: ["Space"], verb: "play", does: "play · stop" },
  { mode: AUDITION, keys: ["L"], verb: "run-line", does: "every voice on the line" },
  { mode: AUDITION, keys: ["V"], verb: "run-voice", does: "every line of the voice" },
  { mode: AUDITION, keys: ["K"], verb: "keep", does: "keep", when: "judge" },
  { mode: AUDITION, keys: ["X"], verb: "no", does: "no", when: "judge" },
  { mode: AUDITION, keys: ["N"], verb: "words", does: "words", when: "judge" },
  { mode: AUDITION, keys: ["P"], verb: "pick", does: "pick", when: "pick" },
  { mode: AUDITION, keys: ["⏎"], verb: "words-save", does: "save", field: AUDITION_WORDS, onControl: true },
  { mode: AUDITION, keys: ["Esc"], verb: "words-drop", does: "drop", field: AUDITION_WORDS },
];

/** Put `table`'s rows in `map`, once: a hot reload runs this module again over the same map. */
export function join(map: Keymap, table: readonly Binding[]): void {
  const mode = table[0]?.mode;
  if (map.rows.some((r) => r.binding.mode === mode)) return;
  (map.rows as Compiled[]).push(...compile(table).rows);
}

join(KEYMAP, audition);
