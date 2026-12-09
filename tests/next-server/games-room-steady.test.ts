// THE ROOM STAYS STILL WHILE THE GAME DOES (the owner, 2026-11-23: "the full timeline tree is re-rendering each couple
// of seconds ... it should stay stable"). Every re-read of the server hands the room's client island new objects; a read
// whose content is unchanged must keep the view the room already holds, so the model memoised on it - and through it
// the ribbon's canvas and the stage's layout, whose effects are keyed on the model - is the same object. A game that
// moved, a picture whose bytes arrived, and a job that moved each change exactly the key that draws them.
import { describe, expect, it, vi } from "vitest";

import type { RoomLive } from "../../app/(studio)/games/[slug]/_live/types.ts";

vi.mock("server-only", () => ({}));

const { fixtureGames } = await import("../../app/(studio)/games/_port/fixture.ts");
const { roomKeys } = await import("../../app/(studio)/games/[slug]/_live/key.ts");
const { hold } = await import("../../app/(studio)/games/[slug]/_room/steady.ts");
const { roomModel } = await import("../../app/(studio)/games/[slug]/_room/model.ts");

const LIVE: RoomLive = { side: "real", head: 7, presence: "listening", waiting: false, jobs: [], casting: {}, rounds: {}, stale: [], dryOnly: true };

/** One server read as the client receives it: read from the port, then serialised across the RSC boundary. */
const read = async () => {
  const v = await fixtureGames.room("the-tide-clock");
  if (v === undefined) throw new Error("the fixture game is gone");
  return JSON.parse(JSON.stringify(v)) as typeof v;
};

/** The room's chain, as Room.tsx runs it: the held view, then the model memoised on that view's identity. */
function room() {
  let held: ReturnType<typeof hold<Awaited<ReturnType<typeof read>>>> | null = null;
  let memo: { view: unknown; m: ReturnType<typeof roomModel> } | null = null;
  return (view: Awaited<ReturnType<typeof read>>, live: RoomLive = LIVE) => {
    held = hold(held, view, roomKeys(view, live).view);
    if (memo?.view !== held.value) memo = { view: held.value, m: roomModel(held.value) };
    return memo.m;
  };
}

describe("the room across re-reads", () => {
  it("keeps the same model for a re-read of an unchanged game", async () => {
    const a = await read();
    const b = await read();
    expect(b).not.toBe(a);
    expect(roomKeys(b, LIVE)).toEqual(roomKeys(a, LIVE));
    const step = room();
    const m1 = step(a);
    for (let k = 0; k < 10; k += 1) expect(step(await read())).toBe(m1);
  });

  it("rebuilds the model when the game moved", async () => {
    const a = await read();
    const step = room();
    const m1 = step(a);
    const first = a.game.screens[0];
    if (first === undefined) throw new Error("the fixture game has no screens");
    const moved = { ...a, game: { ...a.game, updatedAt: "2026-11-23T12:00:00.000Z", screens: [{ ...first, title: "Another title" }, ...a.game.screens.slice(1)] } };
    const m2 = step(moved);
    expect(m2).not.toBe(m1);
    expect(m2.screen.get(first.id)?.title).toBe("Another title");
    expect(step(JSON.parse(JSON.stringify(moved)) as typeof moved)).toBe(m2);
  });

  it("rebuilds the model when a picture's bytes arrive, though the game's stamp did not move", async () => {
    const a = await read();
    const step = room();
    const m1 = step(a);
    const k = a.screens.findIndex((s) => s.picture !== undefined);
    expect(k).toBeGreaterThanOrEqual(0);
    const screens = a.screens.map((s, i) => (i === k && s.picture !== undefined ? { ...s, picture: { ...s.picture, url: `/api/blob/${s.picture.sha}?type=image/png&v=2` } } : s));
    const landed = { ...a, screens };
    expect(landed.game.updatedAt).toBe(a.game.updatedAt);
    expect(step(landed)).not.toBe(m1);
  });

  it("moves only the live key when a job moves", async () => {
    const v = await read();
    const busy: RoomLive = { ...LIVE, jobs: [{ jobId: "job:game-art:the-tide-clock:1", producer: "game-art", state: "running", dry: true, screens: ["s-1"], lines: [], samples: [], ornaments: [] }] };
    const idle = roomKeys(v, LIVE);
    const now = roomKeys(v, busy);
    expect(now.view).toBe(idle.view);
    expect(now.live).not.toBe(idle.live);
    expect(roomKeys(v, JSON.parse(JSON.stringify(busy)) as RoomLive).live).toBe(now.live);
  });

  it("holds by key: the held value survives a new object, a new key replaces it", () => {
    const a = { n: 1 };
    const h1 = hold(null, a, "k1");
    expect(hold(h1, { n: 1 }, "k1")).toBe(h1);
    const h2 = hold(h1, { n: 2 }, "k2");
    expect(h2).not.toBe(h1);
    expect(h2.value).toEqual({ n: 2 });
  });
});
