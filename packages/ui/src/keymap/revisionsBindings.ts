// THE REVISIONS SHEET'S KEYS (/games/<slug>, over the room; tiger games-making C2): the rows walked up and down, the one in
// hand opened in story words, and undone with U.
//
// They join the app's one table when this module loads, and not in bindings.ts, for the reason auditionBindings.ts gives
// (rulesBindings.ts is the same shape). One row opens the sheet from the room's mode.
import { KEYMAP } from "./bindings.ts";
import { compile, type Binding, type Compiled } from "./keymap.ts";

export const REVISIONS = "revisions";

export const revisions: readonly Binding[] = [
  { mode: "games", keys: ["H"], verb: "revisions", does: "revisions" },
  // The ways desk (tiger C4) opens from here too, so the room's first load carries none of waysBindings.ts.
  { mode: "games", keys: ["W"], verb: "ways", does: "ways" },
  { mode: REVISIONS, keys: ["↑", "↓"], verb: "row", does: "revision", repeat: true },
  { mode: REVISIONS, keys: ["⏎"], verb: "open", does: "open" },
  { mode: REVISIONS, keys: ["U"], verb: "revert", does: "revert" },
];

const held = (b: Binding): boolean => KEYMAP.rows.some((r) => r.binding.mode === b.mode && r.binding.verb === b.verb);
// A hot reload runs this module again over the same table.
(KEYMAP.rows as Compiled[]).push(...compile(revisions.filter((b) => !held(b))).rows);
