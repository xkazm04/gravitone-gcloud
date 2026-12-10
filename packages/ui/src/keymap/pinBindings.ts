// THE PIN KEY (/games/<slug>, in the player over the room; tiger C1): pressed in play on a choice, a line or the screen, it opens
// the pin's few words. A `gameplay` row outside the owner's hatch, so whole-game play has it as a test does.
//
// It joins the app's one table when the player's code loads, and not in bindings.ts, for the reason auditionBindings.ts gives.
// P is no key of the game's own (@gt/player input/commands.ts), so the player lets it pass to the studio.
import { KEYMAP } from "./bindings.ts";
import { compile, type Binding, type Compiled } from "./keymap.ts";

export const pin: readonly Binding[] = [{ mode: "gameplay", keys: ["P"], verb: "pin", does: "pin" }];

const held = (b: Binding): boolean => KEYMAP.rows.some((r) => r.binding.mode === b.mode && r.binding.verb === b.verb);
// A hot reload runs this module again over the same table.
(KEYMAP.rows as Compiled[]).push(...compile(pin.filter((b) => !held(b))).rows);
