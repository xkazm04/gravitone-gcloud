// THE ROOM'S UI STATE, as one reducer (spark games S2 WP5): which screen is in hand, which department lens, which
// voice or flag filter, the stage scale, and the production page with the path walked inside it. Only UI concerns
// live here (client-state: the game itself is the server's); the selected screen is also the URL hash, so a reload
// or a pasted link lands on the same screen.
import { clampZoom, Z_STEP } from "./geometry.ts";
import type { Filter } from "./model.ts";

export const LENSES = ["story", "pictures", "voices", "flags", "checks", "look"] as const;
export type Lens = (typeof LENSES)[number];

export type RoomState = {
  readonly sel: string;
  readonly lens: Lens;
  readonly filter: Filter;
  readonly z: number;
  /** The production page is open. */
  readonly page: boolean;
  /** The staging desk is open, over the room or over the page. */
  readonly desk: boolean;
  /** The Rules desk (the game's mechanics) is open. */
  readonly rules: boolean;
  /** The Heart desk (her heart, the beats, the world, the runs and trials: mechanics heart or world) is open. */
  readonly heart: boolean;
  /** The revisions sheet is open (tiger C2). */
  readonly revs: boolean;
  /** The ways desk (the owner's pen on a screen's ways, tiger C4) is open. */
  readonly ways: boolean;
  /** The screens walked inside the page, and where on that path the page stands. */
  readonly hist: readonly string[];
  readonly hpos: number;
};

export type RoomAction =
  | { readonly type: "select"; readonly id: string }
  | { readonly type: "lens"; readonly lens: Lens }
  | { readonly type: "filter"; readonly filter: Filter }
  | { readonly type: "zoom"; readonly dir: 1 | -1 }
  | { readonly type: "scale"; readonly z: number }
  | { readonly type: "open"; readonly id: string }
  | { readonly type: "go"; readonly id: string }
  | { readonly type: "trail"; readonly at: number }
  | { readonly type: "close" }
  | { readonly type: "desk"; readonly open: boolean }
  | { readonly type: "rules"; readonly open: boolean }
  | { readonly type: "heart"; readonly open: boolean }
  | { readonly type: "revs"; readonly open: boolean }
  | { readonly type: "ways"; readonly open: boolean };

export const initialState = (sel: string, z: number): RoomState => ({ sel, lens: "story", filter: null, z: clampZoom(z), page: false, desk: false, rules: false, heart: false, revs: false, ways: false, hist: [], hpos: -1 });

const sameFilter = (a: Filter, b: Filter): boolean => a !== null && b !== null && a.kind === b.kind && a.id === b.id;

/** A lens keeps only the filter it reads: the voice filter under Voices, the flag filter under Flags. */
const keeps = (lens: Lens, f: Filter): boolean => f !== null && ((lens === "voices" && f.kind === "voice") || (lens === "flags" && f.kind === "flag"));

function push(s: RoomState, id: string): RoomState {
  if (s.hist[s.hpos] === id) return { ...s, sel: id };
  const hist = [...s.hist.slice(0, s.hpos + 1), id];
  return { ...s, sel: id, hist, hpos: hist.length - 1 };
}

export function roomReducer(s: RoomState, a: RoomAction): RoomState {
  switch (a.type) {
    case "select":
      return s.sel === a.id ? s : { ...s, sel: a.id };
    case "lens":
      return { ...s, lens: a.lens, filter: keeps(a.lens, s.filter) ? s.filter : null };
    case "filter": {
      // Pressing the filter that is set clears it; a filter brings its lens with it.
      const filter = a.filter === null || sameFilter(s.filter, a.filter) ? null : a.filter;
      const lens: Lens = filter === null ? s.lens : filter.kind === "voice" ? "voices" : "flags";
      return { ...s, filter, lens };
    }
    case "zoom":
      return { ...s, z: clampZoom(s.z + a.dir * Z_STEP) };
    case "scale":
      return { ...s, z: clampZoom(a.z) };
    case "open":
      return push({ ...s, page: true, hist: s.page ? s.hist : [], hpos: s.page ? s.hpos : -1 }, a.id);
    case "go":
      return push(s, a.id);
    case "trail": {
      const id = s.hist[a.at];
      return id === undefined ? s : { ...s, sel: id, hpos: a.at };
    }
    case "close":
      return { ...s, page: false };
    case "desk":
      // The desk walks the act; a page under it goes on from the screen it was left on.
      return s.page && !a.open ? push({ ...s, desk: false }, s.sel) : { ...s, desk: a.open };
    case "rules":
      return { ...s, rules: a.open };
    case "heart":
      return { ...s, heart: a.open };
    case "revs":
      return { ...s, revs: a.open };
    case "ways":
      return { ...s, ways: a.open };
  }
}

/** The page's way back: one step along the walked path, else the first screen leading in (`fallback`). */
export function backAction(s: RoomState, fallback: string | undefined): RoomAction | null {
  if (s.hpos > 0) return { type: "trail", at: s.hpos - 1 };
  return fallback === undefined ? null : { type: "go", id: fallback };
}

/** The screen a URL hash names (`#s-41`), when the game holds it. */
export function screenOfHash(hash: string, has: (id: string) => boolean): string | undefined {
  const id = decodeURIComponent(hash.replace(/^#/, ""));
  return id !== "" && has(id) ? id : undefined;
}

/**
 * The hash to write for the selection, or null for none. `pending` is the screen the hash named when the room opened,
 * not yet selected: until the selection reaches it nothing is written - a write in between would replace `#s-41` with
 * the start screen before the room had read it (the first commit's effects run before the selection from the hash).
 */
export function hashToWrite(current: string, sel: string, pending: string | undefined): string | null {
  if (pending !== undefined && pending !== sel) return null;
  return current.replace(/^#/, "") === sel ? null : `#${sel}`;
}
