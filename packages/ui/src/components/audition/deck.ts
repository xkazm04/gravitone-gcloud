// THE CASTING BOARD'S ONE EAR: the clips a next key could ask for are already loaded, each in its own element, and one
// sounds at a time. useEar points a single element at each new source, so every press opens the file again; between two
// voices on one line that gap is long enough to forget the first, which is the comparison.
//
// The media-playback rules the other players keep: a play that never sounds within the watchdog is failed in words, the
// element's own code is the failure's words, a superseded press says nothing, and `release` lets go of every element.
// The elements come from `make`, so the whole of this runs in a test without a browser.
import { mediaErrorWords, PLAY_WATCHDOG_MS, srcWords } from "../audio/AudioPreview.tsx";
import type { EarState } from "../audio/useEar.ts";
import type { Stop } from "./board.ts";

export type Sound = {
  src: string;
  preload: string;
  currentTime: number;
  readonly duration: number;
  readonly error: { readonly code: number } | null;
  play: () => Promise<void>;
  pause: () => void;
  load: () => void;
  removeAttribute: (name: string) => void;
  addEventListener: (type: "playing" | "ended" | "timeupdate" | "error" | "loadedmetadata", fn: () => void) => void;
};

export type DeckEvents = {
  readonly state: (key: string | null, state: EarState) => void;
  readonly ended: (stop: Stop) => void;
  readonly failed: (words: string | null) => void;
  /** How far into the sounding clip, 0 to 1. */
  readonly clock: (key: string, share: number) => void;
  /** A clip's length in seconds, when its file says. */
  readonly length: (key: string, seconds: number) => void;
};

export type Deck = {
  readonly prime: (stops: readonly Stop[]) => void;
  readonly play: (stop: Stop) => void;
  readonly stop: () => void;
  readonly release: () => void;
};

/** A browser holds some 75 players a frame. A round is at most fifty clips; past this the longest unused goes. */
export const DECK_MAX = 40;

export function openDeck(make: () => Sound, on: DeckEvents): Deck {
  const held = new Map<string, { readonly stop: Stop; readonly el: Sound }>();
  let now: { readonly stop: Stop; readonly el: Sound } | null = null;
  let dog: ReturnType<typeof setTimeout> | null = null;
  let press = 0;

  const calm = (): void => {
    if (dog !== null) clearTimeout(dog);
    dog = null;
  };
  const quiet = (): void => {
    calm();
    press += 1;
    now?.el.pause();
    now = null;
  };
  const fail = (words: string): void => {
    quiet();
    on.state(null, "idle");
    on.failed(words);
  };
  const letGo = (key: string, el: Sound): void => {
    held.delete(key);
    el.pause();
    el.removeAttribute("src");
    el.load();
  };

  const hold = (stop: Stop): { readonly stop: Stop; readonly el: Sound } => {
    const was = held.get(stop.key);
    if (was !== undefined && was.stop.href === stop.href && was.el.error === null) {
      // Most recently wanted last, so what goes first is what nobody came back to.
      held.delete(stop.key);
      held.set(stop.key, was);
      return was;
    }
    if (was !== undefined) letGo(stop.key, was.el);
    const el = make();
    const mine = { stop, el };
    el.addEventListener("playing", () => {
      if (now !== mine) return;
      calm();
      on.state(stop.key, "playing");
    });
    el.addEventListener("ended", () => {
      if (now !== mine) return;
      quiet();
      on.state(null, "idle");
      on.ended(stop);
    });
    el.addEventListener("timeupdate", () => {
      if (now === mine && el.duration > 0) on.clock(stop.key, el.currentTime / el.duration);
    });
    el.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(el.duration)) on.length(stop.key, el.duration);
    });
    // A clip that fails while it only waits its turn says so when it is played.
    el.addEventListener("error", () => {
      if (now === mine) fail(mediaErrorWords(el.error?.code, stop.href));
    });
    el.preload = "auto";
    el.src = stop.href;
    held.set(stop.key, mine);
    for (const [key, h] of held) {
      if (held.size <= DECK_MAX) break;
      if (h !== now && h !== mine) letGo(key, h.el);
    }
    return mine;
  };

  return {
    prime: (stops) => stops.forEach(hold),
    play: (stop) => {
      quiet();
      const mine = hold(stop);
      now = mine;
      const at = press;
      mine.el.currentTime = 0;
      on.failed(null);
      on.state(stop.key, "loading");
      dog = setTimeout(() => fail(`no answer from the player after ${PLAY_WATCHDOG_MS / 1000} s · ${srcWords(stop.href)}`), PLAY_WATCHDOG_MS);
      mine.el.play().catch((e: unknown) => {
        // A newer press, or the element's own error event, has already spoken for this one.
        if (press !== at) return;
        fail(e instanceof Error ? `${e.name} · ${e.message}` : String(e));
      });
    },
    stop: () => {
      quiet();
      on.state(null, "idle");
    },
    release: () => {
      quiet();
      for (const [key, h] of held) letGo(key, h.el);
    },
  };
}
