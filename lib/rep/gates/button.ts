// GATE `button`: the joke lands once, at the end. Exactly one beat carries `button: true` and it sits in the last
// three seconds - a sketch that walks off without one, or lands it early and keeps going, is refused from the data.

import type { GateResult, Sketch } from "../types.ts";
import { sec, verdict } from "./run.ts";

/** The button sits within this much of the end. */
export const BUTTON_WINDOW_S = 3;

export function buttonGate(sketch: Sketch): GateResult {
  const buttons = sketch.beats.filter((b) => b.button === true);
  const from = Math.max(0, sketch.seconds - BUTTON_WINDOW_S);
  const fails: string[] = [];
  if (buttons.length === 0) {
    const last = [...sketch.beats].sort((a, b) => a.t - b.t).at(-1);
    fails.push(last === undefined ? "no beat, so no button" : `no beat carries the button; the last beat is ${last.who} ${last.card} at ${sec(last.t)}`);
  } else if (buttons.length > 1) {
    fails.push(`${buttons.length} buttons, at ${buttons.map((b) => sec(b.t)).join(", ")}; a sketch has one`);
  } else {
    const b = buttons[0]!;
    if (b.t < from - 1e-6 || b.t > sketch.seconds + 1e-6) fails.push(`the button is at ${sec(b.t)}, outside the last ${BUTTON_WINDOW_S} s (${sec(from)} to ${sec(sketch.seconds)})`);
  }
  return verdict("button", fails, [], `one button, at ${sec(buttons[0]?.t ?? 0)} of ${sec(sketch.seconds)}`);
}
