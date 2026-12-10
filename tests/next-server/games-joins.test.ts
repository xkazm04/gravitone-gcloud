// THE JOINS ON THE AGENT DOOR (tiger S4): `gt_games joins` pages the screens one reply answers differently worded ways in, and
// `gt_games note` keeps the agent's verdict beside the game, quoting the line - the notes here are a stub agent's, as the real
// one would write them on The Lantern Quarter before its story fix. A rewrite of the target or of the way drops the note; the
// game's updatedAt never moves for a note; the room reads only the notes still standing. Temp stores; nothing opens foundry-out.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-joins-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_PRODUCE_SIDE"] = "real";
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});
const who = vi.hoisted(() => ({ current: { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 } as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Choice, Game, Line, Screen } from "@gt/domain/game";

import { joinNotesAction } from "../../app/(studio)/games/[slug]/_actions/joins.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { readGame, writeGame } from "../../lib/games/store.ts";

const AT = "2026-12-09T10:00:00.000Z";
const go = (id: string, to: string, label: string): Choice => ({ id, label, to });
const said = (id: string, text: string): Line => ({ id, roleId: "narrator", text, takes: [] });
const screen = (id: string, title: string, choices: readonly Choice[], lines: readonly Line[], extra: Partial<Screen> = {}): Screen => ({ id, title, happens: `On ${id}.`, locationId: "dock", roleIds: [], lines, choices, ...extra });

const SCREENS: readonly Screen[] = [
  screen("s-20", "The Docks", [go("lamp", "s-21", "Go to the lamp"), go("room", "s-22", "Go to the green room")], [said("l-1", "Rain.")]),
  screen("s-21", "Under His Lamp", [go("lie", "s-23", "Lie: you never saw him fall"), go("half", "s-24", "Half-truth: he fell, and you ran like the rest")], [said("l-1", "What did he give you?"), said("l-2", "He gave me nothing, Inspector.")]),
  screen("s-22", "The Green-Tiled Room", [go("lie", "s-23", "Lie: he said nothing to you"), go("half", "s-24", "Half-truth: he said a name you didn't know")], [said("l-1", "What did he hand you?"), said("l-2", "Nobody hands me anything that matters.")]),
  screen("s-23", "The Monocle Reads You", [go("go", "s-28", "Walk away without looking back")], [said("l-1", "Your log says you stopped. A machine that never saw him doesn't stop for eleven seconds."), said("l-2", "Go home.")]),
  screen("s-24", "A Letter, Perhaps", [go("deny", "s-28", "Deny there was any letter"), go("decoy", "s-28", "Show him a lease slip")], [said("l-1", "He fell, you ran. Fine. Couriers carry letters. Who was the letter for?")]),
  screen("s-28", "Home", [], [said("l-1", "Dawn.")], { ending: { kind: "good", name: "Home" } }),
];

function seed(): void {
  const g: Game = {
    slug: "lq",
    title: "Lantern",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
    start: "s-20",
    flags: [],
    roles: [],
    locations: [{ id: "dock", name: "Dock", card: "Wet." }],
    screens: [...SCREENS],
    createdAt: AT,
    updatedAt: AT,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

const AGENT: Agent = { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: { kind: "agent", id: "game-agent" } };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
async function games(op: string, args: Record<string, unknown>): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op, slug: "lq", ...args } } }, { agent: AGENT, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: ToolOut }).result;
}
type JoinOut = { screenId: string; first: { text: string }[]; ways: { way: string; title: string; label: string; last?: { text: string }; note?: { verdict: string; quote: string } }[] };

// What the agent would write: the second lie and the second half-truth are not answered.
const STUB_NOTES = [
  { screenId: "s-23", way: "s-21/lie", verdict: "fits", quote: "never saw him", reason: "answers 'you never saw him fall' directly" },
  { screenId: "s-23", way: "s-22/lie", verdict: "misses", quote: "A machine that never saw him", reason: "the lie was that he said nothing; the reply is about not seeing him" },
  { screenId: "s-24", way: "s-21/half", verdict: "fits", quote: "He fell, you ran.", reason: "echoes the half-truth" },
  { screenId: "s-24", way: "s-22/half", verdict: "misses", quote: "He fell, you ran.", reason: "the half-truth was a name; the reply answers a fall" },
] as const;

beforeEach(() => {
  rmSync(path.join(ROOT, "games"), { recursive: true, force: true });
  seed();
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("gt_games joins", () => {
  it("lists s-23 with both lies and s-24 with both half-truths, each way with its screen, label and last line", async () => {
    const r = await games("joins", {});
    expect(r.isError).toBeUndefined();
    const joins = r.structuredContent["joins"] as JoinOut[];
    expect(r.structuredContent["total"]).toBe(3);
    const s23 = joins.find((j) => j.screenId === "s-23");
    expect(s23?.first[0]?.text).toMatch(/never saw him/);
    expect(s23?.ways.map((w) => [w.way, w.title, w.label, w.last?.text])).toEqual([
      ["s-21/lie", "Under His Lamp", "Lie: you never saw him fall", "He gave me nothing, Inspector."],
      ["s-22/lie", "The Green-Tiled Room", "Lie: he said nothing to you", "Nobody hands me anything that matters."],
    ]);
    expect(joins.find((j) => j.screenId === "s-24")?.ways.map((w) => w.way)).toEqual(["s-21/half", "s-22/half"]);
  });
  it("pages: limit and next", async () => {
    const a = await games("joins", { limit: 2 });
    expect((a.structuredContent["joins"] as JoinOut[]).map((j) => j.screenId)).toEqual(["s-23", "s-24"]);
    expect(a.structuredContent["next"]).toBe(2);
    const b = await games("joins", { from: 2, limit: 2 });
    expect((b.structuredContent["joins"] as JoinOut[]).map((j) => j.screenId)).toEqual(["s-28"]);
    expect(b.structuredContent["next"]).toBeUndefined();
  });
});

describe("gt_games note", () => {
  it("keeps the agent's verdicts beside the game without moving it, and the read shows them on their ways", async () => {
    for (const n of STUB_NOTES) expect((await games("note", n)).isError).toBeUndefined();
    expect((await readGame("lq")).updatedAt).toBe(AT);
    const joins = (await games("joins", { screenIds: ["s-23", "s-24"] })).structuredContent["joins"] as JoinOut[];
    const misses = joins.flatMap((j) => j.ways.filter((w) => w.note?.verdict === "misses").map((w) => `${j.screenId} ${w.way}`));
    expect(misses).toEqual(["s-23 s-22/lie", "s-24 s-22/half"]);
    const room = await joinNotesAction({ slug: "lq" });
    expect(room.ok && room.value.notes.length).toBe(4);
  });
  it("refuses a quote that is not the game's words, a way that is not into the join, and a reason past 140", async () => {
    expect((await games("note", { ...STUB_NOTES[1], quote: "words nobody wrote" })).isError).toBe(true);
    expect((await games("note", { ...STUB_NOTES[1], way: "s-20/lamp" })).isError).toBe(true);
    expect((await games("note", { ...STUB_NOTES[1], reason: "x".repeat(141) })).isError).toBe(true);
  });
  it("a second note on a way replaces the first", async () => {
    await games("note", STUB_NOTES[1]);
    await games("note", { ...STUB_NOTES[1], verdict: "fits", reason: "on reflection it does" });
    const room = await joinNotesAction({ slug: "lq" });
    expect(room.ok && room.value.notes.map((n) => n.verdict)).toEqual(["fits"]);
  });
  it("the split clears the notes by text hash: new screens for the second lie and half-truth, s-23 rewritten", async () => {
    for (const n of STUB_NOTES) await games("note", n);
    const g = await readGame("lq");
    const fixed: Game = {
      ...g,
      screens: [
        ...g.screens.map((s) => {
          if (s.id === "s-22") return { ...s, choices: s.choices.map((c) => (c.id === "lie" ? { ...c, to: "s-60" } : c.id === "half" ? { ...c, to: "s-61" } : c)) };
          if (s.id === "s-23") return { ...s, lines: [said("l-1", "You never saw him fall. Then why did your log stop for eleven seconds?"), ...s.lines.slice(1)] };
          return s;
        }),
        screen("s-60", "Nothing To You", [go("go", "s-28", "Leave")], [said("l-1", "He said nothing to you. Eleven seconds of nothing.")]),
        screen("s-61", "A Name", [go("go", "s-28", "Leave")], [said("l-1", "A name you didn't know. Say it anyway.")]),
      ],
    };
    await writeGame(fixed);
    const room = await joinNotesAction({ slug: "lq" });
    // s-23's words moved, and s-24 is entered by one way now - no longer a join: every note goes.
    expect(room.ok && room.value.notes).toEqual([]);
    expect(room.ok && room.value.dropped).toBe(4);
    expect(((await games("joins", {})).structuredContent["joins"] as JoinOut[]).map((j) => j.screenId)).toEqual(["s-28"]);
  });
});
