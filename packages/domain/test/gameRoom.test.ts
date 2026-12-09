import { describe, expect, it } from "vitest";

import { NARRATOR, type Game, type Line, type Take } from "../src/game.ts";
import { actOf, gameActs, gameBeats, gameDepartments, gameSpeakers, playedTake } from "../src/gameRoom.ts";
import { CLEAN, bend, choice, plus, screen } from "./fixtures/game.clean.ts";

// WHAT THE PRODUCTION ROOM READS OFF A GAME (spark games S2 WP4): the beat is the LONGEST path from a root, so a merge
// sits after the longer branch; acts come from the id blocks; the department counts read what the screens hold.

const SHA = "a".repeat(64);
const take = (id: string, chars: number): Take => ({ id, blobSha: SHA, voiceId: "v-1", chars, at: "2026-11-22T10:00:00.000Z" });
const never = (): boolean => false;

describe("beats", () => {
  it("a merge sits one past the LONGER branch into it", () => {
    // s-1 -> s-2 -> s-3 -> s-4 and s-1 -> s-4: s-4 is beat 3, not 1.
    const g: Pick<Game, "screens"> = {
      screens: [screen("s-1", [choice("a", "s-2"), choice("b", "s-4")]), screen("s-2", [choice("c", "s-3")]), screen("s-3", [choice("d", "s-4")]), screen("s-4", [], { ending: { kind: "good", name: "End" } })],
    };
    const b = gameBeats(g);
    expect([...b.beat.entries()]).toEqual([
      ["s-1", 0],
      ["s-2", 1],
      ["s-3", 2],
      ["s-4", 3],
    ]);
    expect(b.longest).toBe(4);
    expect(b.from.get("s-4")).toEqual(["s-1", "s-3"]);
  });

  it("reads the clean DAG: the join s-4 after both branches, the endings after it", () => {
    const b = gameBeats(CLEAN);
    expect(b.beat.get("s-4")).toBe(2);
    expect(b.beat.get("s-5")).toBe(3);
    expect(b.longest).toBe(4);
  });

  it("an orphan is a root of its own; a loop still gets beats and the walk ends", () => {
    const g = plus(screen("s-8", [choice("x", "s-9")]), screen("s-9", [choice("y", "s-8")]));
    const b = gameBeats(g);
    expect(b.beat.get("s-8")).toBe(0);
    expect(b.beat.get("s-9")).toBe(1);
    expect(gameBeats({ screens: [] }).longest).toBe(0);
  });
});

describe("acts", () => {
  it("numbers acts by id block and spans each act's beats", () => {
    expect([actOf("s-1"), actOf("s-100"), actOf("s-101"), actOf("s-412")]).toEqual([1, 1, 2, 5]);
    const g: Pick<Game, "screens"> = { screens: [screen("s-1", [choice("a", "s-2")]), screen("s-2", [choice("b", "s-101")]), screen("s-101", [], { ending: { kind: "bad", name: "Gone" } })] };
    expect(gameActs(g, gameBeats(g))).toEqual([
      { act: 1, screens: 2, firstBeat: 0, lastBeat: 1, lines: 4, first: "s-1", endings: 0 },
      { act: 2, screens: 1, firstBeat: 2, lastBeat: 2, lines: 2, first: "s-101", endings: 1 },
    ]);
  });
});

describe("departments and speakers", () => {
  it("counts what is written, drawn, cast and voiced, and what waits on whom", () => {
    const v = { id: "v1", blobSha: SHA, prompt: "p", refs: ["plate:hall"], at: "2026-11-22T10:00:00.000Z" };
    const g = bend("s-1", (s) => ({ ...s, image: { variants: [v], picked: "v1" }, lines: s.lines.map((l, i): Line => (i === 0 ? { ...l, takes: [take("t1", 9)] } : l)) }), bend("s-2", (s) => ({ ...s, happens: "", image: { variants: [v] } })));
    const d = gameDepartments(g, (l, t) => t.chars !== [...l.text].length);
    expect(d).toMatchObject({ screens: 7, written: 6, drawn: 2, picked: 1, variants: 2, roles: 1, cast: 0, lines: 14, voiced: 1, takes: 1, stale: 0, uncast: 1, choices: 8, flags: 2 });
    expect(d.waiting).toEqual({ lines: 13, voices: 2 });
    expect(d.endings).toEqual({ good: 1, bad: 1, neutral: 1 });
    expect(gameDepartments(g, () => true).stale).toBe(1);
  });

  it("lists each speaker with its lines per act; the narrator last and cast", () => {
    const sp = gameSpeakers(CLEAN);
    expect(sp.map((s) => [s.id, s.lines, s.cast])).toEqual([
      ["ada", 7, false],
      [NARRATOR, 7, true],
    ]);
    expect(sp[0]?.screens).toHaveLength(7);
    expect(sp[0]?.perAct).toEqual([7]);
  });

  it("counts no dry take and no dry voice, and never plays a dry take over a recorded one", () => {
    const dry: Take = { ...take("t2", 9), dry: true };
    const withTakes = (takes: Take[]) => bend("s-1", (s) => ({ ...s, lines: s.lines.map((l, i): Line => (i === 0 ? { ...l, takes } : l)) }));
    expect(gameDepartments(withTakes([dry]), never)).toMatchObject({ voiced: 0, takes: 0, waiting: { lines: 14 } });
    expect(gameDepartments(withTakes([take("t1", 9), dry]), never)).toMatchObject({ voiced: 1, takes: 1, waiting: { lines: 13 } });
    const l: Line = { id: "l1", roleId: "ada", text: "Hi", takes: [take("t1", 2), dry] };
    expect(playedTake(l)?.id).toBe("t1");
    expect(playedTake({ ...l, takes: [dry] })?.id).toBe("t2");
    const voiced = (over: object) => ({ ...CLEAN, roles: CLEAN.roles.map((r) => ({ ...r, voiceId: "v", ...over })) });
    expect([gameDepartments(voiced({}), never), gameDepartments(voiced({ voiceDry: true }), never)].map((d) => [d.cast, d.uncast])).toEqual([[1, 0], [0, 1]]);
    expect(gameSpeakers(voiced({ voiceDry: true }))[0]?.cast).toBe(false);
  });

  it("plays the active take, else the newest", () => {
    const l: Line = { id: "l1", roleId: "ada", text: "Hi", takes: [take("t1", 2), take("t2", 2)] };
    expect(playedTake(l)?.id).toBe("t2");
    expect(playedTake({ ...l, active: "t1" })?.id).toBe("t1");
    expect(playedTake({ ...l, takes: [] })).toBeUndefined();
    expect(gameDepartments({ ...CLEAN, screens: [] }, never).waiting).toEqual({ lines: 0, voices: 0 });
  });
});
