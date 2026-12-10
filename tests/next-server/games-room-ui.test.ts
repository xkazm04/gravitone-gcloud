// THE PRODUCTION ROOM'S PURE HALF (spark games S2 WP5): the model the room reads off a RoomView, the stage's geometry
// and its mounting window, the room's reducer, and the room rendered on the server from the fixture side. The scale
// clause of the acceptance ("a 1,000-screen game keeps the stage at ~30 mounted cards") is held here by COUNT, over a
// synthetic game built in memory: no timing is asserted (tests/measure/games-scale.mts and the live measure report it).
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { Game, Screen } from "@gt/domain/game";

vi.mock("server-only", () => ({}));
// The room reads its remembered device through the shell's store; here a real one over nothing stored.
vi.mock("../../app/(studio)/_shell/Providers.tsx", async () => {
  const [{ createStore }, { KEYS }, { readJson }] = await Promise.all([import("@gt/ui/storage/store"), import("../../app/(studio)/_shell/keys.ts"), import("../../app/(studio)/_shell/plain.ts")]);
  const made = createStore(KEYS, () => null, readJson);
  if (!made.ok) throw made.error;
  return { useShell: () => ({ store: made.value, toast: () => undefined }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const { fixtureGames } = await import("../../app/(studio)/games/_port/fixture.ts");
const { buildRoom } = await import("../../app/(studio)/games/_port/room.ts");
const { find, matches, roomModel } = await import("../../app/(studio)/games/[slug]/_room/model.ts");
const { layoutStage, mountWindow, ribbonGeom, viewBeats } = await import("../../app/(studio)/games/[slug]/_room/geometry.ts");
const { backAction, hashToWrite, initialState, roomReducer, screenOfHash } = await import("../../app/(studio)/games/[slug]/_room/state.ts");
const { Room } = await import("../../app/(studio)/games/[slug]/_room/Room.tsx");

/** The room's live read with nothing in flight, and acts that are never pressed on a server render (WP6a). */
const LIVE = { side: "fixture", head: 0, presence: "none", waiting: false, jobs: [], casting: {}, rounds: {}, stale: [], dryOnly: true } as const;
const KEYS = { view: "view", live: "live" };
const never = (): Promise<never> => Promise.reject(new Error("an act pressed during a server render"));
const ACTS = { editLine: never, setActiveTake: never, pickVariant: never, keepBranch: never, dropBranch: never, say: never, askArt: never, askArtSample: never, askOrnaments: never, askLine: never, askUncovered: never, confirm: never, casting: never, recordSlate: never, markVoice: never, pickSlate: never, pickVoice: never, pickHud: never, pickArt: never, pickShell: never, readShell: never, saveTweak: never, dropHud: never, stage: never, handBack: never, keptTakes: never, addTrack: never, dropTrack: never, keepWalk: never, dropWalk: never, check: never, setMechanics: never, live: never, settleReading: never, keepPromise: never, dropPromise: never, revisions: never, revisionDiff: never, revertRevision: never, ways: { keep: never, asIf: never, handBack: never } };

const fixture = async () => {
  const v = await fixtureGames.room("the-tide-clock");
  if (v === undefined) throw new Error("the fixture game is gone");
  return v;
};

/** A game of `n` screens: beats of one to four, each screen choosing up to two of the next beat, the last all endings. */
function synthetic(n: number): Game {
  const beats: string[][] = [];
  let id = 1;
  for (let b = 0; id <= n; b += 1) {
    const size = Math.min(n - id + 1, b === 0 ? 1 : 1 + ((b * 7) % 4));
    beats.push(Array.from({ length: size }, () => `s-${id++}`));
  }
  const screens: Screen[] = beats.flatMap((col, b) =>
    col.map((sid, k) => {
      const ahead = beats[b + 1] ?? [];
      const to = [...new Set([ahead[k % Math.max(1, ahead.length)], ahead[(k + 1) % Math.max(1, ahead.length)]].filter((x): x is string => x !== undefined))];
      for (let i = k; i < ahead.length; i += col.length) if (!to.includes(ahead[i] as string)) to.push(ahead[i] as string);
      return { id: sid, title: `Screen ${sid}`, happens: "Rain.", locationId: "dock", roleIds: [], lines: [], choices: to.map((t, i) => ({ id: `c${i}`, label: `to ${t}`, to: t })), ...(ahead.length === 0 ? { ending: { kind: "good" as const, name: `End ${sid}` } } : {}) };
    }),
  );
  const at = "2026-11-23T00:00:00.000Z";
  return { slug: "synthetic", title: "Synthetic", concepts: [], start: "s-1", flags: [], roles: [], locations: [{ id: "dock", name: "Dock", card: "A dock." }], screens, createdAt: at, updatedAt: at };
}

describe("the room's model", () => {
  it("places every screen once, by beat, and every edge goes forward", async () => {
    const m = roomModel(await fixture());
    expect(m.cols.flat().sort()).toEqual([...m.screen.keys()].sort());
    for (const e of m.edges) expect(m.beat.get(e.to) ?? 0).toBeGreaterThan(m.beat.get(e.from) ?? 0);
    m.cols.forEach((c, d) => c.forEach((id, i) => expect([m.beat.get(id), m.row.get(id)]).toEqual([d, i])));
  });

  it("indexes endings by beat, flags by where they are written and read, and finds by words", async () => {
    const m = roomModel(await fixture());
    const beats = m.endings.map((id) => m.beat.get(id) ?? 0);
    expect(beats).toEqual([...beats].sort((a, b) => a - b));
    const f = m.flags.get("told_keeper");
    expect(f?.writes.length).toBeGreaterThan(0);
    for (const u of f?.reads ?? []) expect(matches(m, { kind: "flag", id: "told_keeper" }, u.screen)).toBe(true);
    expect(find(m, "amos").hits.length).toBeGreaterThan(0);
    expect(find(m, "zzzz-nothing").total).toBe(0);
  });
});

describe("the stage's geometry", () => {
  it("gives a lone screen the full card and a crowded beat pictures alone", () => {
    const g = layoutStage([["a"], ["b", "c", "d", "e", "f", "g", "h", "i"]], 1, 693);
    expect(g.boxes.get("a")?.tier).toBe("m-rich");
    expect(g.boxes.get("b")?.tier).toBe("m-pic");
    const col = ["b", "c", "d", "e", "f", "g", "h", "i"].map((id) => g.boxes.get(id));
    for (let i = 1; i < col.length; i += 1) expect((col[i]?.y ?? 0) >= (col[i - 1]?.y ?? 0) + (col[i - 1]?.h ?? 0)).toBe(true);
  });

  it("keeps a 1,000-screen game's mounted cards near thirty wherever the stage is scrolled", () => {
    const m = roomModel(buildRoom(synthetic(1000), "fixture", () => false));
    expect(m.screen.size).toBe(1000);
    const g = layoutStage(m.cols, 1, 693);
    const viewW = 1202;
    let most = 0;
    for (let x = 0; x < g.width; x += 997) {
      const w = mountWindow(g, x, viewW);
      const n = m.cols.slice(w.a, w.b + 1).reduce((a, c) => a + c.length, 0);
      most = Math.max(most, n);
      const v = viewBeats(g, x, viewW);
      expect(w.a).toBeLessThanOrEqual(Math.floor(v.a));
      expect(w.b).toBeGreaterThanOrEqual(Math.min(g.maxBeat, Math.floor(v.b)));
    }
    expect(most).toBeLessThanOrEqual(40);
  });

  it("keeps a short game's ribbon slivers pictures, never bars", () => {
    const r = ribbonGeom(1326, 150, 5, 2);
    expect(r.sw).toBeLessThanOrEqual((r.th * 16) / 9);
  });
});

describe("the room's reducer", () => {
  it("walks the page's path and back along it", () => {
    let s = initialState("s-1", 1);
    s = roomReducer(s, { type: "open", id: "s-1" });
    s = roomReducer(s, { type: "go", id: "s-2" });
    s = roomReducer(s, { type: "go", id: "s-4" });
    expect([s.page, s.sel, s.hist, s.hpos]).toEqual([true, "s-4", ["s-1", "s-2", "s-4"], 2]);
    const back = backAction(s, undefined);
    expect(back).toEqual({ type: "trail", at: 1 });
    if (back !== null) s = roomReducer(s, back);
    expect(s.sel).toBe("s-2");
    s = roomReducer(s, { type: "close" });
    s = roomReducer(s, { type: "open", id: "s-7" });
    expect([s.hist, s.hpos]).toEqual([["s-7"], 0]);
  });

  it("brings a filter's lens with it, clears it on a second press, and a lens drops another kind's filter", () => {
    let s = initialState("s-1", 1);
    s = roomReducer(s, { type: "filter", filter: { kind: "voice", id: "wren" } });
    expect([s.lens, s.filter?.id]).toEqual(["voices", "wren"]);
    s = roomReducer(s, { type: "lens", lens: "flags" });
    expect(s.filter).toBeNull();
    s = roomReducer(s, { type: "filter", filter: { kind: "flag", id: "told_keeper" } });
    s = roomReducer(s, { type: "filter", filter: { kind: "flag", id: "told_keeper" } });
    expect(s.filter).toBeNull();
    expect(roomReducer(initialState("s-1", 9), { type: "zoom", dir: 1 }).z).toBe(1.45);
  });
});

describe("the URL hash", () => {
  it("selects the screen #s-N names, and writes nothing over it until that screen is the selection", () => {
    const has = (id: string): boolean => ["s-1", "s-2"].includes(id);
    expect(screenOfHash("#s-2", has)).toBe("s-2");
    expect(screenOfHash("#s-99", has)).toBeUndefined();
    // the first commit still holds the start screen: #s-2 stays
    expect(hashToWrite("#s-2", "s-1", "s-2")).toBeNull();
    // the selection reached s-2: the composer and the directions name it, and the hash already says so
    const s = roomReducer(initialState("s-1", 1), { type: "select", id: "s-2" });
    expect(s.sel).toBe("s-2");
    expect(hashToWrite("#s-2", s.sel, "s-2")).toBeNull();
    // a later pick is written
    expect(hashToWrite("#s-2", "s-1", undefined)).toBe("#s-1");
  });
});

describe("the room on the fixture side", () => {
  it("draws every named hook and an honest absence for pictures that are not on this device", async () => {
    const html = renderToStaticMarkup(h(Room, { view: await fixture(), live: LIVE, keys: KEYS, acts: ACTS }));
    for (const role of ["agent-bar", "game-title", "ribbon", "ribbon-canvas", "ribbon-act", "ribbon-ending", "stage", "act-mark", "stage-act", "inspector", "dept"]) expect(html, role).toContain(`data-role="${role}"`);
    expect(html).toContain("not on this device");
    expect(html).not.toContain("<img");
    // WP6a: the acts are real - nothing is drawn planned, the composer is live, the agent's presence is read.
    expect(html).not.toMatch(/planned/);
    expect(html).toContain("nobody listening");
    expect(html).toContain("three branches from");
  });

  it("names the owning device and turns every act off on a read-only game", async () => {
    const v = await fixture();
    const html = renderToStaticMarkup(h(Room, { view: { ...v, readOnly: { owner: "dev-abc", ownerName: "studio-pc", at: "2026-11-22T10:00:00.000Z" } }, live: LIVE, keys: KEYS, acts: ACTS }));
    expect(html).toContain("read-only · studio-pc");
    expect(html).toMatch(/aria-label="Direction for the agent"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*aria-label="Direction for the agent"/);
  });
});
