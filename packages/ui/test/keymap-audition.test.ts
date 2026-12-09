import { describe, expect, test } from "vitest";

import { audition, AUDITION, AUDITION_WORDS, join } from "../src/keymap/auditionBindings.ts";
import { BINDINGS, KEYMAP } from "../src/keymap/bindings.ts";
import { chordsOf } from "../src/keymap/chord.ts";
import { compile, conflicts, problems, resolve } from "../src/keymap/keymap.ts";
import { NO_TARGET } from "../src/keymap/target.ts";

const ALL: ReadonlySet<string> = new Set(["judge", "pick"]);
const verb = (key: string, target = NO_TARGET, facts = ALL) => resolve(KEYMAP, { chords: chordsOf({ key }), repeat: false, target }, AUDITION, facts)?.binding.verb;

describe("the casting board's keys in the app's one table", () => {
  test("they are in the table the dispatcher reads, and not in the one every page downloads", () => {
    expect(KEYMAP.rows.filter((r) => r.binding.mode === AUDITION)).toHaveLength(audition.length);
    expect(BINDINGS.some((b) => b.mode === AUDITION)).toBe(false);
  });

  test("the whole table holds together with them in it", () => {
    expect(conflicts(KEYMAP)).toEqual([]);
    expect(problems(KEYMAP)).toEqual([]);
    expect(compile(audition).problems).toEqual([]);
  });

  test("joining twice adds nothing: a hot reload runs the module again over the same table", () => {
    const n = KEYMAP.rows.length;
    join(KEYMAP, audition);
    expect(KEYMAP.rows).toHaveLength(n);
  });

  test("a round that is only heard binds the plays and no verdict", () => {
    expect(["ArrowDown", "k", "x", "n", "p"].map((k) => verb(k, NO_TARGET, new Set()))).toEqual(["voice", undefined, undefined, undefined, undefined]);
  });

  test("every verb is one bare key, and in the words field a letter is a letter", () => {
    expect(["ArrowDown", "ArrowRight", " ", "l", "v", "k", "x", "n", "p"].map((k) => verb(k))).toEqual(["voice", "line", "play", "run-line", "run-voice", "keep", "no", "words", "pick"]);
    const field = { editable: true, field: AUDITION_WORDS, control: true };
    expect(["k", "Enter", "Escape"].map((k) => verb(k, field))).toEqual([undefined, "words-save", "words-drop"]);
  });
});
