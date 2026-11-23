// Split out of bindings.ts (its 400-line cap) when the games room joined the keymap; compiled with the rest there.
import type { Binding } from "./keymap.ts";

const NINE = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

// THE PRODUCTION ROOM (/games/<slug>; contest games-story-tree-r2 C/1 "The Production Room"): the winner's keys, kept
// as it bound them (room.js 356-386). The room is `games`; the production page opened over it is `gamepage`, a mode
// of its own rather than `games.page`, because the winner's page hears none of the room's keys (a department letter
// pressed on the page does not switch the lens under it). Escape on the page is the layer's close.
export const games: Binding[] = [
  { mode: "games", keys: ["←", "→"], verb: "along", does: "along", repeat: true },
  { mode: "games", keys: ["↑", "↓"], verb: "branch", does: "branch", repeat: true },
  { mode: "games", keys: ["⏎"], verb: "open", does: "production page" },
  { mode: "games", keys: NINE, verb: "act", does: "act" },
  { mode: "games", keys: ["S", "P", "V", "F", "C", "L"], verb: "lens", does: "department" },
  { mode: "games", keys: ["/"], verb: "find", does: "find" },
  { mode: "games", keys: ["-", "+"], alias: ["_", "="], verb: "scale", does: "scale" },
  { mode: "games", keys: ["Home"], verb: "start", does: "start" },
  { mode: "games", keys: ["Esc"], verb: "clear", does: "back", when: "filter" },
  { mode: "games", keys: ["[", "]"], verb: "match", does: "match", when: "filter" },
  { mode: "gamepage", keys: ["⌫", "←"], verb: "back", does: "back" },
  { mode: "gamepage", keys: ["→"], verb: "first", does: "first choice" },
  { mode: "gamepage", keys: NINE, verb: "choose", does: "choice" },
  // The player over the room (WP6b; S3 P0): Space or → brings the next subtitle, a number takes the choice offered at
  // that place, Backspace walks one screen back, Home starts again from the screen it opened on, D the owner's drawer,
  // Escape (the layer's close) back to the room on the screen it was on.
  { mode: "gameplay", keys: ["Space", "→"], verb: "next", does: "next line" },
  { mode: "gameplay", keys: NINE, verb: "choose", does: "choice" },
  { mode: "gameplay", keys: ["⌫"], verb: "back", does: "back" },
  { mode: "gameplay", keys: ["Home"], verb: "restart", does: "start again" },
  { mode: "gameplay", keys: ["D"], verb: "drawer", does: "owner" },
  { mode: "gameplay", keys: ["Esc"], verb: "room", does: "room" },
];
