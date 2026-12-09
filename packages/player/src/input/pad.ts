import type { Command } from "./commands.ts";
import { DIRS, type Dir } from "./nav.ts";

// A GAMEPAD AS COMMANDS (spark game-engine WP-B2). The browser tells of a pad only by being asked, every frame: it is asked only
// while a pad is connected and the player is seen. `readPad` is the pure part: one reading against the last.

export type PadReading = { readonly buttons: readonly { readonly pressed: boolean }[]; readonly axes: readonly number[] };

/** The standard mapping's indexes. */
const BUTTONS: readonly (readonly [number, Command])[] = [
  [0, "take"],
  [1, "back"],
  [2, "auto"],
  [3, "hide"],
  [4, "back"],
  [5, "forward"],
  [7, "skip"],
  [8, "quick"],
  [9, "pause"],
];
const DPAD: Readonly<Record<Dir, number>> = { up: 12, down: 13, left: 14, right: 15 };
/** The stick counts past `on` and lets go under `off`, so a thumb resting near the edge does not stutter. */
const STICK = { on: 0.6, off: 0.4 } as const;
const REPEAT = { first: 420, then: 130 } as const;

export type PadState = { readonly down: ReadonlySet<number>; readonly dir?: Dir; /** When the held direction fires again. */ readonly next: number };
/** Nothing held. A pad's buttons count from the first reading on: what is held as it connects is not a press. */
export const PAD_START: PadState = { down: new Set(), next: 0 };

function dirNow(p: PadReading, was: Dir | undefined): Dir | undefined {
  const pressed = DIRS.find((d) => p.buttons[DPAD[d]]?.pressed === true);
  if (pressed !== undefined) return pressed;
  const [x, y] = [p.axes[0] ?? 0, p.axes[1] ?? 0];
  if (Math.max(Math.abs(x), Math.abs(y)) < (was === undefined ? STICK.on : STICK.off)) return undefined;
  return Math.abs(x) > Math.abs(y) ? (x < 0 ? "left" : "right") : y < 0 ? "up" : "down";
}

export function readPad(p: PadReading, was: PadState | undefined, now: number): { readonly state: PadState; readonly commands: readonly Command[] } {
  const down = new Set(p.buttons.flatMap((b, i) => (b.pressed ? [i] : [])));
  const dir = dirNow(p, was?.dir);
  const held = dir === undefined ? {} : { dir };
  if (was === undefined) return { state: { down, ...held, next: now + REPEAT.first }, commands: [] };
  const commands: Command[] = BUTTONS.filter(([i]) => down.has(i) && !was.down.has(i)).map(([, c]) => c);
  if (dir === undefined) return { state: { down, next: 0 }, commands };
  if (dir !== was.dir) return { state: { down, dir, next: now + REPEAT.first }, commands: [...commands, dir] };
  return now >= was.next ? { state: { down, dir, next: now + REPEAT.then }, commands: [...commands, dir] } : { state: { down, dir, next: was.next }, commands };
}

/** The browser as far as pads go. */
export type PadWindow = {
  readonly navigator: { getGamepads(): readonly ((PadReading & { readonly index: number; readonly connected: boolean }) | null)[] };
  readonly document: { readonly hidden: boolean; addEventListener(type: "visibilitychange", fn: () => void): void; removeEventListener(type: "visibilitychange", fn: () => void): void };
  addEventListener(type: "gamepadconnected" | "gamepaddisconnected", fn: () => void): void;
  removeEventListener(type: "gamepadconnected" | "gamepaddisconnected", fn: () => void): void;
  requestAnimationFrame(fn: (now: number) => void): number;
  cancelAnimationFrame(id: number): void;
};

/** Send every pad's commands to `on` until the undo it answers. */
export function followPads(win: PadWindow, on: (c: Command) => void): () => void {
  const states = new Map<number, PadState>();
  let frame: number | undefined;
  const pads = (): readonly (PadReading & { readonly index: number })[] => win.navigator.getGamepads().flatMap((p) => (p === null || !p.connected ? [] : [p]));
  const tick = (now: number): void => {
    frame = undefined;
    const all = pads();
    for (const p of all) {
      const r = readPad(p, states.get(p.index), now);
      states.set(p.index, r.state);
      for (const c of r.commands) on(c);
    }
    if (all.length > 0 && !win.document.hidden) frame = win.requestAnimationFrame(tick);
  };
  const look = (): void => {
    const here = new Set(pads().map((p) => p.index));
    for (const i of [...states.keys()]) if (!here.has(i) || win.document.hidden) states.delete(i);
    const run = here.size > 0 && !win.document.hidden;
    if (run && frame === undefined) frame = win.requestAnimationFrame(tick);
    if (!run && frame !== undefined) {
      win.cancelAnimationFrame(frame);
      frame = undefined;
    }
  };
  look();
  win.addEventListener("gamepadconnected", look);
  win.addEventListener("gamepaddisconnected", look);
  win.document.addEventListener("visibilitychange", look);
  return () => {
    win.removeEventListener("gamepadconnected", look);
    win.removeEventListener("gamepaddisconnected", look);
    win.document.removeEventListener("visibilitychange", look);
    if (frame !== undefined) win.cancelAnimationFrame(frame);
  };
}
