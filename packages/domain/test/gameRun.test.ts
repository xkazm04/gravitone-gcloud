import { describe, expect, it } from "vitest";

import type { Game, Screen } from "../src/game.ts";
import { parseGame } from "../src/game.schema.ts";
import { holds, type Expr } from "../src/gameExpr.ts";
import { flagsOnShortestPath, hereOf, offered, shown, takenOn } from "../src/gamePlay.ts";
import { advance, back, choose, forward, historyOf, startPlay, type Play } from "../src/gameRun.ts";
import { CLEAN, choice, screen } from "./fixtures/game.clean.ts";

// THE ORDER OF A SCREEN AND THE PLAYER'S POSITION (spark game-engine E1-1). HUB: s-1 has a one-time and a gated choice and
// a route for when both are closed; s-2 comes back to it; s-3 writes on arrival and speaks one of two lines.

const line = (id: string, when?: Expr) => ({ id, roleId: "ada", text: `Line ${id}.`, takes: [], ...(when === undefined ? {} : { when }) });
const HUB: Game = {
  ...CLEAN,
  start: "s-1",
  screens: [
    screen("s-1", [choice("ask", "s-2", { once: true, sets: [{ flag: "coins", op: "add", value: 1 }] }), choice("pay", "s-3", { when: { flag: "coins", op: "gt", value: 5 }, closedNote: "Six coins" })], {
      lines: [line("a"), line("b")],
      sets: [{ flag: "coins", op: "add", value: 1 }],
      next: [{ id: "out", to: "s-3" }],
    }),
    screen("s-2", [], { lines: [line("c")], next: [{ id: "home", to: "s-1" }] }),
    screen("s-3", [], { lines: [line("rich", { flag: "coins", op: "gt", value: 9 }), line("poor", { not: { flag: "coins", op: "gt", value: 9 } })], ending: { kind: "good", name: "Out" }, next: [{ id: "never", to: "s-1" }] }),
  ],
};
const must = (p: Play | undefined): Play => {
  if (p === undefined) throw new Error("no start");
  return p;
};
const START = must(startPlay(HUB));
const press = (p: Play, n: number): Play => (n === 0 ? p : press(advance(HUB, p), n - 1));
const at = (p: Play): string => `${hereOf(p.walk)?.screen}:${p.line}`;

describe("conditions", () => {
  const st = { trust: true, coins: 3 };
  const t: Expr = { flag: "trust", op: "eq", value: true };
  const rich: Expr = { flag: "coins", op: "gt", value: 5 };
  it("compose by all, any and not; an absent one holds", () => {
    expect([holds({ all: [t, rich] }, st), holds({ any: [t, rich] }, st), holds({ not: rich }, st), holds({ all: [t, { not: rich }] }, st), holds(undefined, st)]).toEqual([false, true, true, true, true]);
  });
  it("are held by the door to a depth of 4 and 16 comparisons", () => {
    const gated = (when: Expr): Game => ({ ...HUB, screens: HUB.screens.map((s, i): Screen => (i === 1 ? { ...s, lines: [line("c", when)] } : s)) });
    expect(parseGame(gated({ not: { not: { not: t } } })).ok).toBe(true);
    expect(parseGame(gated({ not: { not: { not: { not: t } } } })).ok).toBe(false);
    expect(parseGame(gated({ all: [{ any: Array.from({ length: 9 }, () => t) }, { any: Array.from({ length: 8 }, () => t) }] })).ok).toBe(false);
  });
});

describe("a screen in order", () => {
  it("writes its own sets on arrival, the start screen included, after the choice's", () => {
    expect(hereOf(START.walk)?.flags["coins"]).toBe(1);
    const back1 = press(choose(HUB, press(START, 2), "ask"), 1);
    expect(at(back1)).toBe("s-1:0");
    expect(hereOf(back1.walk)?.flags["coins"]).toBe(3);
  });
  it("shows a closed choice locked unless it hides, and a spent one not at all", () => {
    const s = HUB.screens[0] as Screen;
    const here = hereOf(START.walk);
    expect(shown(s, here?.flags ?? {}).map((x) => [x.choice.id, x.open])).toEqual([["ask", true], ["pay", false]]);
    const hidden = { ...s, choices: s.choices.map((c) => ({ ...c, closed: "hide" as const })) };
    expect(shown(hidden, here?.flags ?? {}).map((x) => x.choice.id)).toEqual(["ask"]);
    const again = press(choose(HUB, press(START, 2), "ask"), 1);
    expect(offered(s, hereOf(again.walk)?.flags ?? {}, takenOn(again.walk))).toEqual([]);
  });
  it("takes the route on the last line's press only when no choice is open", () => {
    expect(at(press(START, 2))).toBe("s-1:2");
    expect(press(START, 3)).toEqual(press(START, 2));
    const again = press(choose(HUB, press(START, 2), "ask"), 1);
    expect(at(press(again, 1))).toBe("s-1:1");
    expect(at(press(again, 2))).toBe("s-3:0");
  });
  it("speaks only the lines whose condition holds, and an ending has no way on", () => {
    const end = press(choose(HUB, press(START, 2), "ask"), 3);
    expect(historyOf(HUB, end).filter((h) => h.kind === "line" && h.screen === "s-3")).toEqual([{ kind: "line", step: 3, line: 0, screen: "s-3", lineId: "poor", roleId: "ada", text: "Line poor." }]);
    expect(at(press(end, 5))).toBe("s-3:1");
    const open: Game = { ...HUB, screens: HUB.screens.map((s) => (s.id === "s-3" ? { ...s, choices: [choice("on", "s-1")] } : s)) };
    expect(choose(open, end, "on")).toBe(end);
  });
});

describe("back and forward", () => {
  const end = press(choose(HUB, press(START, 2), "ask"), 3);
  it("retrace every line, choice and route, both ways, to the same play", () => {
    const seen: Play[] = [end];
    for (let p = back(HUB, end); p !== seen.at(-1); p = back(HUB, p)) seen.push(p);
    expect(seen.map(at)).toEqual(["s-3:0", "s-1:1", "s-1:0", "s-2:0", "s-1:2", "s-1:1", "s-1:0"]);
    let p = seen.at(-1) as Play;
    for (let i = seen.length - 2; i >= 0; i -= 1) {
      p = forward(HUB, p);
      expect(p).toEqual(seen[i]);
    }
    expect(forward(HUB, p)).toBe(p);
  });
  it("bring a one-time choice back, and another choice drops the future", () => {
    let p = end;
    while (at(p) !== "s-1:2") p = back(HUB, p);
    expect(p.future).toEqual(["ask", "home", "out"]);
    expect(choose(HUB, p, "ask").future).toEqual(["home", "out"]);
    expect(choose(HUB, { ...p, future: ["other"] }, "ask").future).toEqual([]);
  });
});

describe("the shortest way", () => {
  it("goes through routes and one-time choices as a player would", () => {
    expect(flagsOnShortestPath(HUB, "s-3")?.path.map((s) => s.via)).toEqual([undefined, { choice: "ask", label: "Go ask" }, { route: "home" }, { route: "out" }]);
  });
});
