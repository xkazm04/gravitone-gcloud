import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Choice, Game, Screen } from "@gt/domain/game";
import { DEFAULT_BANDS, type GameMechanics } from "@gt/domain/gameMechanics";
import { reachTo } from "@gt/domain/gameReach";
import { advance, choose, startPlay, type Play } from "@gt/domain/gameRun";
import { emptyProfile, type Profile } from "@gt/domain/gameSave";

import { FlowPage } from "../src/shell/flow/FlowPage.tsx";
import { colsOf, flowLayout, openingOf } from "../src/shell/flow/layout.ts";
import { playFrom, playFromFlags } from "../src/shell/flow/playFrom.ts";
import { choicesAt } from "../src/state/moves.ts";
import { GAME } from "./fixtureGame.ts";

// THE FLOWCHART (spark game-mechanics WP-3): the map's layout, the page's words against a profile, play from here, and the
// choice menu's marks and odds.

const profileOf = (p: Partial<Profile>): Profile => ({ ...emptyProfile(GAME.slug), ...p });

/** A story numbered like a real one: five acts of 60 to 70 screens over eight places, each screen leading to the next two. */
function bigGame(count: number): Game {
  const places = ["docks", "exchange", "tunnels", "quarter", "roost", "mission", "chapel", "vault"];
  const ids: string[] = [];
  for (let act = 0; ids.length < count; act += 1) for (let k = 1; k <= 66 && ids.length < count; k += 1) ids.push(`s-${act * 100 + k}`);
  const screens = ids.map((id, i): Screen => {
    const to = [ids[i + 1], ids[i + 2]].filter((x): x is string => x !== undefined);
    const choices = to.map((t, j): Choice => ({ id: `c${j}`, label: `to ${t}`, to: t }));
    return { id, title: `Title ${id}`, happens: id, locationId: places[(i * 7) % places.length] ?? "docks", roleIds: [], lines: [], choices, ...(to.length === 0 ? { ending: { kind: "good" as const, name: "Last Light" } } : {}) };
  });
  return { ...GAME, slug: "big", start: ids[0] ?? "s-1", screens, locations: places.map((id) => ({ id, name: `Place ${id}`, card: "c" })) };
}

describe("flowLayout", () => {
  const big = bigGame(326);
  const seen = { screens: big.screens.filter((_, i) => i % 3 === 0).map((s) => s.id), endings: [] as string[] };

  it("lays out 326 screens in under 50 ms", () => {
    flowLayout(big, seen);
    const t0 = performance.now();
    const m = flowLayout(big, seen);
    expect(performance.now() - t0).toBeLessThan(50);
    expect(m.nodes).toHaveLength(326);
    expect(m.acts.map((a) => a.act)).toEqual([1, 2, 3, 4, 5]);
  });

  it("is the same map whatever order the screens are stored in", () => {
    const shuffled = { ...big, screens: [...big.screens].reverse() };
    expect(flowLayout(shuffled, seen)).toEqual(flowLayout(big, seen));
  });

  it("gives every screen its own cell inside the width, and acts never overlap", () => {
    const m = flowLayout(big, seen, 20);
    const cells = new Set(m.nodes.map((n) => `${n.x},${n.y}`));
    expect(cells.size).toBe(m.nodes.length);
    expect(m.nodes.every((n) => n.x >= 0 && n.x < 20)).toBe(true);
    for (const [a, b] of m.acts.slice(1).map((b, i) => [m.acts[i], b] as const)) expect((a?.y ?? 0) + (a?.h ?? 0)).toBeLessThan(b.y);
    for (const n of m.nodes) {
      const a = m.acts.find((x) => x.act === n.act);
      expect(n.y).toBeGreaterThanOrEqual((a?.y ?? 0) + 2);
      expect(n.y).toBeLessThan((a?.y ?? 0) + (a?.h ?? 0));
    }
  });

  it("names nothing unseen: no title, no place name, no ending name", () => {
    const m = flowLayout(GAME, { screens: ["s-101", "s-102", "s-901"], endings: ["s-901"] });
    const by = new Map(m.nodes.map((n) => [n.id, n]));
    expect(by.get("s-101")).toMatchObject({ lit: true, title: "The Pier" });
    expect(by.get("s-103")?.title).toBeUndefined();
    expect(by.get("s-902")).toEqual(expect.objectContaining({ lit: false, ending: { kind: "bad" } }));
    expect(by.get("s-901")?.ending).toEqual({ kind: "good", name: "Across" });
    expect(m.endings).toEqual({ met: 1, all: 2 });
    const none = flowLayout(GAME, { screens: [], endings: [] });
    expect(none.places.every((p) => p.name === undefined)).toBe(true);
  });

  it("draws an edge only between two seen screens, taken when a profile's choice or a route walked it", () => {
    const m = flowLayout(GAME, { screens: ["s-101", "s-102", "s-902"], endings: [], choices: ["s-101/run"] });
    expect(m.edges).toEqual([
      { from: "s-101", to: "s-102", taken: true },
      { from: "s-102", to: "s-902", taken: false },
    ]);
  });

  it("opens on the newest ending met, else the newest screen seen, else the start", () => {
    const m = flowLayout(GAME, { screens: [], endings: [] });
    expect(openingOf(m, { screens: ["s-101", "s-102"], endings: ["s-902"] }, GAME.start)).toBe("s-902");
    expect(openingOf(m, { screens: ["s-101", "s-102"], endings: [] }, GAME.start)).toBe("s-102");
    expect(openingOf(m, { screens: [], endings: [] }, GAME.start)).toBe("s-101");
  });

  it("keeps a block about twice as wide as tall and never wider than the map", () => {
    expect([1, 5, 24].map((n) => colsOf(n, 36))).toEqual([1, 4, 7]);
    expect(colsOf(24, 3)).toBe(3);
  });
});

describe("FlowPage", () => {
  const draw = (p: Profile, playFromOn = true): string => renderToStaticMarkup(createElement(FlowPage, { game: GAME, profile: p, marks: true, playFrom: playFromOn, onPlayFrom: () => undefined, onClose: () => undefined }));

  it("writes no word of a screen the player has not seen", () => {
    const html = draw(profileOf({ screens: ["s-101", "s-102", "s-902"], endings: ["s-902"] }));
    expect(html).toContain("The Pier");
    expect(html).toContain("Left Behind");
    for (const secret of ["The Hall", "Open Water", "Across"]) expect(html).not.toContain(secret);
    expect(html).toContain('data-page="flow"');
    expect(html).toContain("3 / 5");
    expect(html).toContain("1 / 2 endings");
  });

  it("offers play from here only when the game allows it", () => {
    const p = profileOf({ screens: ["s-101", "s-102", "s-902"], endings: ["s-902"] });
    expect(draw(p)).toContain("Play from here");
    expect(draw(p, false)).not.toContain("Play from here");
  });
});

describe("play from here", () => {
  it("stands on the screen with the flags of the fewest steps there", () => {
    expect(playFromFlags(GAME, "s-103")).toEqual(reachTo(GAME, "s-103")?.flags);
    expect(playFrom(GAME, "s-103")).toEqual({ walk: [{ screen: "s-103", flags: { brave: false } }], line: 0, future: [] });
    expect(playFrom(GAME, "s-999")).toBeUndefined();
  });
});

describe("choicesAt marks and odds", () => {
  const readAll = (g: Game, p: Play): Play => {
    let at = p;
    for (let i = 0; i < 10; i += 1) at = advance(g, at);
    return at;
  };
  const withMech = (m: GameMechanics): Game => ({
    ...GAME,
    mechanics: m,
    flags: [...GAME.flags, { name: "nerve", type: "int", initial: 2, min: 0, max: 4 }],
    screens: GAME.screens.map((s) => (s.id === "s-102" ? { ...s, timer: undefined, choices: s.choices.map((c) => (c.id === "slip" ? { ...c, check: { stat: "nerve", target: 9, fail: { to: "s-902" } } } : c)) } : s)) as Screen[],
  });
  const atGate = (g: Game): Play => {
    const start = startPlay(g);
    if (start === undefined) throw new Error("no start");
    return readAll(g, choose(g, readAll(g, start), "wait") ?? start);
  };

  it("marks a choice an earlier run took, only with flowchart marks on and a profile given", () => {
    const g = withMech({ flowchart: { marks: true, playFrom: true } });
    const p = atGate(g);
    const prof = profileOf({ choices: ["s-102/stay"] });
    expect(choicesAt(g, p, prof).map((c) => [c.id, c.taken])).toEqual([["slip", undefined], ["stay", true]]);
    expect(choicesAt(g, p).every((c) => c.taken === undefined)).toBe(true);
    expect(choicesAt(withMech({ flowchart: { marks: false, playFrom: true } }), p, prof).every((c) => c.taken === undefined)).toBe(true);
    expect(choicesAt(withMech({}), p, prof).every((c) => c.taken === undefined)).toBe(true);
  });

  it("shows a check's chance with the stat added: exact, in words, or not at all", () => {
    const at = (odds: "exact" | "words" | "hidden"): string | undefined => {
      const g = withMech({ checks: { dice: "2d6", odds, bands: DEFAULT_BANDS } });
      return choicesAt(g, atGate(g)).find((c) => c.id === "slip")?.odds;
    };
    // 2d6 + 2 >= 9 is 2d6 >= 7: 21 of 36.
    expect(at("exact")).toBe("58%");
    expect(at("words")).toBe("risky");
    expect(at("hidden")).toBeUndefined();
    const off = withMech({});
    expect(choicesAt(off, atGate(off)).find((c) => c.id === "slip")?.odds).toBeUndefined();
  });
});
