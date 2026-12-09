import { describe, expect, it } from "vitest";

import { commandOf, type Command } from "../src/input/commands.ts";
import { nearestThat, onPref, type Box } from "../src/input/nav.ts";
import { followPads, readPad, type PadReading, type PadState, type PadWindow } from "../src/input/pad.ts";

// KEYS, PADS AND WHERE A DIRECTION LEADS (src/input), with no browser: rectangles, readings and a window made here.

const key = (k: string, more: Partial<Parameters<typeof commandOf>[0]> = {}): Command | undefined => commandOf({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...more });
const pad = (buttons: readonly number[], axes: readonly number[] = [0, 0]): PadReading => ({ buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i) })), axes });

describe("keys", () => {
  it("reads a command, a choice's number, and leaves the browser's own chords alone", () => {
    expect([key("Enter"), key("F"), key("3"), key("Tab")]).toEqual(["take", "skip", { choice: 3 }, undefined]);
    expect(key("f", { ctrlKey: true })).toBeUndefined();
    expect(key("constructor")).toBeUndefined();
  });
});

describe("a pad", () => {
  const run = (...steps: readonly (readonly [number, PadReading])[]): readonly (readonly Command[])[] => {
    let was: PadState | undefined;
    return steps.map(([now, p]) => {
      const r = readPad(p, was, now);
      was = r.state;
      return r.commands;
    });
  };

  it("sends a press once, and none for what is held as it connects", () => {
    expect(run([0, pad([0])], [16, pad([0])], [32, pad([])], [48, pad([0, 9])], [64, pad([0, 9])])).toEqual([[], [], [], ["take", "pause"], []]);
  });

  it("repeats a held direction after a wait, from the d-pad or the stick", () => {
    expect(run([0, pad([])], [10, pad([13])], [400, pad([13])], [440, pad([13])], [500, pad([13])], [580, pad([13])])).toEqual([[], ["down"], [], ["down"], [], ["down"]]);
    // It holds down to 0.4 once it counts, and 0.5 alone never starts.
    expect(run([0, pad([])], [10, pad([], [0.5, 0])], [20, pad([], [0.9, 0.1])], [30, pad([], [0.5, 0])], [40, pad([], [0.1, 0])])).toEqual([[], [], ["right"], [], []]);
  });

  it("is asked only while one is connected and the page is seen", () => {
    const on = new Map<string, () => void>();
    let frame: ((now: number) => void) | undefined;
    const state = { pads: [] as (PadReading & { index: number; connected: boolean })[], hidden: false };
    const win: PadWindow = {
      navigator: { getGamepads: () => state.pads },
      document: {
        get hidden() {
          return state.hidden;
        },
        addEventListener: (t, fn) => void on.set(t, fn),
        removeEventListener: (t) => void on.delete(t),
      },
      addEventListener: (t, fn) => void on.set(t, fn),
      removeEventListener: (t) => void on.delete(t),
      requestAnimationFrame: (fn) => {
        frame = fn;
        return 1;
      },
      cancelAnimationFrame: () => {
        frame = undefined;
      },
    };
    const got: Command[] = [];
    const undo = followPads(win, (c) => void got.push(c));
    expect(frame).toBeUndefined();
    const step = (p: PadReading, now: number): void => {
      state.pads = [{ ...p, index: 0, connected: true }];
      const f = frame;
      frame = undefined;
      f?.(now);
    };
    state.pads = [{ ...pad([]), index: 0, connected: true }];
    on.get("gamepadconnected")?.();
    step(pad([]), 0);
    step(pad([0]), 16);
    expect(got).toEqual(["take"]);
    state.hidden = true;
    on.get("visibilitychange")?.();
    expect(frame).toBeUndefined();
    state.hidden = false;
    on.get("visibilitychange")?.();
    expect(frame).toBeDefined();
    undo();
    expect([frame, on.size]).toEqual([undefined, 0]);
  });
});

describe("a direction", () => {
  const grid: readonly Box[] = [0, 1, 2, 3, 4, 5].map((i) => ({ left: (i % 3) * 110, top: Math.floor(i / 3) * 60, width: 100, height: 50 }));

  it("goes to the nearest that way by where things stand, and nowhere at the edge", () => {
    expect([nearestThat("right", grid, 0), nearestThat("down", grid, 1), nearestThat("up", grid, 5), nearestThat("left", grid, 3)]).toEqual([1, 4, 2, undefined]);
  });

  it("moves a preference across the list and changes it the other way, however the sheet lays it", () => {
    const row = grid.slice(0, 3);
    const column = row.map((b, i) => ({ ...b, left: 0, top: i * 60 }));
    expect([onPref("right", row, 0), onPref("up", row, 0), onPref("down", row, 0)]).toEqual([{ to: 1 }, { by: 1 }, { by: -1 }]);
    expect([onPref("down", column, 0), onPref("right", column, 0), onPref("left", column, 0)]).toEqual([{ to: 1 }, { by: 1 }, { by: -1 }]);
  });
});
