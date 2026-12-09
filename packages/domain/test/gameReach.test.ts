import { describe, expect, it } from "vitest";

import type { Choice, Flag, Screen } from "../src/game.ts";
import { changedFlags, choose, flagsOnShortestPath, follow, startWalk, type PlayGame, type Walk } from "../src/gamePlay.ts";
import { reachTo } from "../src/gameReach.ts";
import { CLEAN, choice, screen } from "./fixtures/game.clean.ts";

// THE WAY TO ONE SCREEN (spark game-engine WP-B2). Small stories with a gate, a one-time choice and a route, and one deep one
// whose flags the older search drowns in.

const game = (screens: readonly Screen[], flags: readonly Flag[] = CLEAN.flags): PlayGame => ({ flags, screens, start: "s-1" });
const ids = (w: Walk | undefined): readonly string[] => (w ?? []).map((s) => s.screen);

/** The same walk made again by a player's own picks. */
function replay(g: PlayGame, path: Walk): Walk {
  let w = startWalk(g) ?? [];
  for (const st of path.slice(1)) w = st.via !== undefined && "choice" in st.via ? choose(g, w, st.via.choice) : follow(g, w);
  return w;
}

const GATED = game([
  screen("s-1", [choice("on", "s-3"), choice("learn", "s-2", { sets: [{ flag: "trust", op: "set", value: true }] })]),
  screen("s-2", [choice("home", "s-1")]),
  screen("s-3", [choice("door", "s-4", { when: { flag: "trust", op: "eq", value: true } }), choice("home", "s-1")]),
  screen("s-4", []),
  screen("s-5", []),
]);

describe("reachTo", () => {
  it("goes round by what opens the gate, and carries the flags it wrote", () => {
    const r = reachTo(GATED, "s-4");
    expect(ids(r?.path)).toEqual(["s-1", "s-2", "s-1", "s-3", "s-4"]);
    expect(r?.flags["trust"]).toBe(true);
    expect(replay(GATED, r?.path ?? [])).toEqual(r?.path);
    expect([...changedFlags(r?.path.slice(0, 2) ?? [])]).toEqual(["trust"]);
  });

  it("keeps a one-time choice spent, and spends it to open the route it bars", () => {
    const g = game([screen("s-1", [choice("ask", "s-2", { once: true })], { next: [{ id: "out", to: "s-3" }] }), screen("s-2", [choice("home", "s-1")]), screen("s-3", [])]);
    expect(ids(reachTo(g, "s-3")?.path)).toEqual(["s-1", "s-2", "s-1", "s-3"]);
  });

  it("sees a route kept shut by an open choice that leads off the road", () => {
    const gate = { flag: "trust", op: "eq", value: false } as const;
    const g = game([
      screen("s-1", [choice("rest", "s-2"), choice("tell", "s-2", { sets: [{ flag: "trust", op: "set", value: true }] })]),
      screen("s-2", [choice("wander", "s-4", { when: gate })], { next: [{ id: "out", to: "s-3" }] }),
      screen("s-3", []),
      screen("s-4", []),
    ]);
    const r = reachTo(g, "s-3");
    expect(r?.path[1]?.via).toMatchObject({ choice: "tell" });
    expect(ids(r?.path)).toEqual(["s-1", "s-2", "s-3"]);
  });

  it("answers null for what no play reaches, what the game lacks, and past its limit", () => {
    expect([reachTo(GATED, "s-5"), reachTo(GATED, "s-99"), reachTo(GATED, "s-4", 2)]).toEqual([null, null, null]);
    expect(reachTo({ flags: [], screens: GATED.screens }, "s-4")).toBeNull();
  });

  it("is as short as the search that looks at everything", () => {
    for (const id of ["s-1", "s-2", "s-3", "s-4"]) expect(reachTo(GATED, id)?.path.length).toBe(flagsOnShortestPath(GATED, id)?.path.length);
  });

  it("reaches the end of a story whose flags nothing reads again", () => {
    // Twenty scenes, each a yes or a no that is written down: a million positions, of which the last gate reads one.
    const n = 20;
    const flags: readonly Flag[] = Array.from({ length: n }, (_, i) => ({ name: `f${i}`, type: "bool", initial: false, describe: "" }) as Flag);
    const deep = game(
      [
        ...Array.from({ length: n }, (_, i) => {
          const to = `s-${i + 2}`;
          const gate: Partial<Choice> = i === n - 1 ? { when: { flag: "f0", op: "eq", value: true } } : {};
          return screen(`s-${i + 1}`, [choice("no", to, gate), choice("yes", to, { ...gate, sets: [{ flag: `f${i}`, op: "set", value: true }] })]);
        }),
        screen(`s-${n + 1}`, []),
      ],
      flags,
    );
    const end = `s-${n + 1}`;
    expect(flagsOnShortestPath(deep, end)).toBeNull();
    const r = reachTo(deep, end, 200);
    expect(r?.path.length).toBe(n + 1);
    expect(r?.flags["f0"]).toBe(true);
    expect(replay(deep, r?.path ?? [])).toEqual(r?.path);
  });
});
