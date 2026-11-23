import { describe, expect, it } from "vitest";

import type { ScoutGraph } from "@gt/domain/scoutGraph";

import { readGameFacts } from "../../app/(studio)/games/_list/facts.ts";
import { fixtureGames } from "../../app/(studio)/games/_port/fixture.ts";
import type { CanvasGame, CanvasPort, CanvasView } from "../../app/(studio)/scout/canvas/_port/contract.ts";
import { gameLines } from "../../app/(studio)/scout/canvas/_canvas/games.ts";
import { openGame } from "../../app/(studio)/scout/canvas/_canvas/lanes/acts.ts";
import { gamePipe, laneOf } from "../../app/(studio)/scout/canvas/_canvas/lanes/model.ts";
import { buildScene } from "../../app/(studio)/scout/canvas/_canvas/scene/index.ts";
import { CanvasStore } from "../../app/(studio)/scout/canvas/_canvas/store.ts";

// The scout canvas's games basin (spark games S2 WP7): a lane per game, its road the domain's GAME_STAGES with the
// game's own stage lit, its facts read off the /games port, and a click that leaves for the game's room.

const graph: ScoutGraph = { builtAt: "t", nodes: [], edges: [], groups: [], nights: 0, batches: 0, open: {}, paused: [] };
const view: CanvasView = {
  graph, channels: [], media: {}, notes: [], goal: { text: "", targets: [] }, audio: {}, slots: [], today: "2026-11-23",
  caps: { verdicts: true, notes: true, steer: true, audio: true, dispatch: false }, refusals: {},
};
const game = (slug: string, extra: Partial<CanvasGame> = {}): CanvasGame => ({ slug, title: slug, stage: "art", screens: 8, pictured: 2, roles: 2, cast: 0, lines: 11, voiced: 1, findings: 0, ...extra });

describe("the games basin", () => {
  it("is drawn only while the side holds a game, southernmost, a river each", () => {
    expect(buildScene(view).basins.map((b) => b.key)).toEqual(["song", "video", "reel"]);
    const s = buildScene({ ...view, games: [game("a"), game("b", { stage: "playable" })] });
    expect(s.basins.map((b) => b.key)).toEqual(["song", "video", "reel", "games"]);
    const b = s.basins.find((x) => x.key === "games");
    expect(b?.rivers.map((r) => r.key)).toEqual(["game:a", "game:b"]);
    expect(b?.provs.map((p) => p.name)).toEqual(["Decision stories"]);
  });

  it("lights the game's own stage on its road: the stages before it achieved, its own being made, the rest not reached", () => {
    const s = buildScene({ ...view, games: [game("a"), game("b", { stage: "playable" }), game("c", { stage: "concepts" })] });
    const road = (k: string) => {
      const r = s.riverBy.get(k);
      if (r === undefined) throw new Error(`no lane ${k}`);
      return laneOf(r).segs.map((g) => `${g.station.id}:${g.tone}`);
    };
    expect(road("game:a")).toEqual(["concepts:emerald", "outline:emerald", "screens:emerald", "art:cyan", "cast:faint", "lines:faint", "playable:faint"]);
    expect(road("game:b")).toEqual(["concepts", "outline", "screens", "art", "cast", "lines", "playable"].map((x) => `${x}:emerald`));
    expect(road("game:c")[0]).toBe("concepts:cyan");
    expect(road("game:c").slice(1).every((x) => x.endsWith(":faint"))).toBe(true);
    // the lane's one row carries the same road, the game's title and its figures
    const r = s.riverBy.get("game:a");
    const p = r === undefined ? null : gamePipe(r);
    expect(p?.label).toBe("a");
    expect(p?.sub).toBe("8 screens · pictured 2/8 · cast 0/2 · voiced 1/11 · 0 findings");
    expect(p?.segs.map((g) => g.tone)).toEqual(["emerald", "emerald", "emerald", "cyan", "faint", "faint", "faint"]);
    // the continent's games line is the same count summed over its lanes
    expect(s.basins.find((b) => b.key === "games")?.rivers).toHaveLength(3);
  });

  it("reads the fixture side's game off the /games port, and says it in the work's figures", async () => {
    const facts = await readGameFacts(fixtureGames);
    const tide = facts.find((g) => g.slug === "the-tide-clock");
    expect(tide).toEqual({ slug: "the-tide-clock", title: "The Tide Clock", stage: "art", screens: 8, pictured: 2, roles: 2, cast: 0, lines: 11, voiced: 1, findings: 0 });
    expect(gameLines(tide as CanvasGame)).toEqual(["The Tide Clock · art", "8 screens · pictured 2/8 · cast 0/2 · voiced 1/11 · 0 findings"]);
    expect(gameLines(game("x", { owner: "studio-pc", findings: 1 }))).toEqual(["x · on studio-pc · art", "8 screens · pictured 2/8 · cast 0/2 · voiced 1/11 · 1 finding"]);
  });

  it("a click on a game's lane, its row or a station on it, leaves for the game's room", () => {
    const st = new CanvasStore({ ...view, games: [game("the tide")] }, {} as CanvasPort, { productions: [], cores: [] });
    const went: string[] = [];
    st.routeWith((h) => went.push(h));
    const r = st.scene.riverBy.get("game:the tide");
    if (r === undefined) throw new Error("no river");
    st.openSheet({ type: "river", ref: r });
    const sp = r.stationPts[2];
    if (sp === undefined) throw new Error("no station");
    st.openSheet({ type: "station", ref: sp });
    // the lane's row at town zoom (render/mount.ts) goes the same way
    openGame(st, "the tide");
    expect(went).toEqual(["/games/the%20tide", "/games/the%20tide", "/games/the%20tide"]);
    expect(st.ui.sheetOpen).toBe(false);
  });
});
