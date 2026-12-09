// `gt_games check` AND THE WALKS AND IDS AROUND IT (spark game-engine WP-A; app/_server/mcp/tools/gamesCheck.ts) through
// the JSON-RPC layer over a temp games folder: the search with its witnesses, may-strand settled only by a finished one,
// the saved walks an agent writes, the event loop given back, and the two lists an agent may not send.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-check-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { readFileSync, rmSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Choice, Game, Screen } from "@gt/domain/game";

import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { createGame, readGame, writeGame } from "../../lib/games/store.ts";

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const READER: Agent = { name: "reader", scope: "read", who: { who: "reader", kind: "agent" }, actor: { kind: "agent", id: "reader" } };
const WRITER: Agent = { ...READER, scope: "act" };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };

type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
async function games(op: string, args: Record<string, unknown>, agent: Agent = WRITER): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op, ...args } } }, { agent, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: ToolOut }).result;
}

const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: "x", locationId: "hall", roleIds: [], lines: [], choices, ...extra });
const key = (value: boolean) => ({ flag: "key", op: "eq", value }) as const;
const out = screen("s-9", [], { ending: { kind: "good", name: "Out" } });

async function made(slug: string, screens: readonly Screen[], extra: Partial<Game> = {}): Promise<void> {
  const { game } = await createGame(slug, "Check");
  await writeGame({
    ...game,
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
    start: "s-1",
    flags: [{ name: "key", type: "bool", initial: false }, { name: "n", type: "int", initial: 0 }],
    locations: [{ id: "hall", name: "Hall", card: "a hall" }],
    screens,
    ...extra,
  });
}
const strands = (o: ToolOut): unknown[] => (o.structuredContent["findings"] as { kind: string; screenId?: string }[]).filter((f) => f.kind === "may-strand").map((f) => f.screenId);

const START = screen("s-1", [go("take", "s-2", { sets: [{ flag: "key", op: "set", value: true }] }), go("leave", "s-2")]);
const SPLIT = screen("s-2", [go("open", "s-3", { when: key(true) }), go("climb", "s-3", { when: key(false) })]);
const LOCKED = screen("s-3", [go("unlock", "s-9", { when: key(true) })]);
const COUNTER = screen("s-1", [go("more", "s-1", { sets: [{ flag: "n", op: "add", value: 1 }] }), go("out", "s-9", { when: { flag: "n", op: "lt", value: 0 } })]);

beforeAll(async () => {
  await made("planted", [START, SPLIT, LOCKED, out]);
  await made("endless", [COUNTER, SPLIT, LOCKED, out]);
});

describe("gt_games check", () => {
  it("answers a planted stuck state with the picks that reach it, to a read token, and writes nothing", async () => {
    const file = path.join(ROOT, "games", "planted", "game.json");
    const before = readFileSync(file, "utf8");
    const r = await games("check", { slug: "planted" }, READER);
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent["search"]).toMatchObject({ complete: true, stuck: [{ screenId: "s-3", picks: ["leave", "climb"] }], endings: ["s-9"], unreached: [], neverOffered: [] });
    expect((await games("check", { slug: "planted", endingPicks: true }, READER)).structuredContent["search"]).toMatchObject({ endings: [{ screenId: "s-9", picks: ["take", "open", "unlock"] }] });
    expect(readFileSync(file, "utf8")).toBe(before);
  });
  it("clears may-strand where the finished search left no one stuck, and only there", async () => {
    expect(strands(await games("read", { slug: "planted" }))).toEqual(["s-2", "s-3"]);
    const r = await games("check", { slug: "planted" });
    expect(strands(r)).toEqual(["s-3"]);
    expect(r.structuredContent["cleared"]).toEqual(["s-2"]);
  });
  it("an unfinished search clears nothing and leaves out what it does not know", async () => {
    const r = await games("check", { slug: "endless", maxStates: 2000 });
    expect(r.structuredContent["search"]).toEqual({ complete: false, states: 2000, stuck: [], endings: [] });
    expect(strands(r)).toEqual(["s-2", "s-3"]);
    expect(r.structuredContent["cleared"]).toEqual([]);
  });
  it("gives the event loop back while it searches", async () => {
    let ticks = 0;
    const t = setInterval(() => { ticks += 1; }, 1);
    await games("check", { slug: "endless", maxStates: 200_000 });
    clearInterval(t);
    expect(ticks).toBeGreaterThan(3);
  });
});

describe("the saved walks", () => {
  const walk = (id: string, picks: readonly string[], screenId: string) => ({ id, name: id, picks, expect: { screen: screenId } });
  it("are written by id beside the owner's, read back, and played", async () => {
    await writeGame({ ...(await readGame("planted")), tests: [walk("owners", ["take", "open", "unlock"], "s-9")] });
    expect((await games("write", { slug: "planted", tests: [walk("mine", ["leave", "open"], "s-3")] })).isError).toBeUndefined();
    expect(((await games("read", { slug: "planted" })).structuredContent["tests"] as { id: string }[]).map((t) => t.id)).toEqual(["owners", "mine"]);
    expect((await games("check", { slug: "planted" })).structuredContent["tests"]).toEqual([
      { id: "owners", name: "owners", pass: true, screenId: "s-9", faults: [] },
      { id: "mine", name: "mine", pass: false, screenId: "s-2", faults: [{ kind: "pick-closed", pick: "open", index: 1 }] },
    ]);
    await games("write", { slug: "planted", tests: [walk("mine", ["leave", "climb"], "s-3")] });
    expect((await readGame("planted")).tests?.map((t) => t.picks)).toEqual([["take", "open", "unlock"], ["leave", "climb"]]);
  });
  it("pass the door", async () => {
    expect((await games("write", { slug: "planted", tests: [{ id: "bad" }] })).structuredContent).toMatchObject({ code: "invalid" });
  });
});

describe("what an agent may not send", () => {
  it.each([["tracks", [{ id: "rain", name: "Rain", kind: "music", blobSha: "a".repeat(64), seconds: 3 }]], ["retired", []]])("refuses %s", async (k, v) => {
    const before = await readGame("planted");
    expect((await games("write", { slug: "planted", start: "s-1", [k]: v })).isError).toBe(true);
    expect(await readGame("planted")).toEqual(before);
  });
  it("refuses a removed screen's id, in a write and in a proposal", async () => {
    await made("removed", [START, SPLIT, LOCKED, out, screen("s-4", [go("x", "s-9")])]);
    expect((await games("remove_screens", { slug: "removed", ids: ["s-4"] })).isError).toBeUndefined();
    expect((await games("read", { slug: "removed" })).structuredContent["retired"]).toEqual(["s-4"]);
    const again = screen("s-4", []);
    expect((await games("write", { slug: "removed", screens: [again] })).structuredContent).toMatchObject({ code: "invalid" });
    const p = await games("propose_branches", { slug: "removed", from: "s-2", options: [[screen("s-5", [])], [again], [screen("s-6", [])]] });
    expect(p.structuredContent).toMatchObject({ code: "invalid" });
    expect((await readGame("removed")).proposals).toBeUndefined();
  });
});

describe("the levers and the mechanics marks (spark game-mechanics WP-5)", () => {
  it("check counts the levers a game pulls; read marks a screen that rolls or is live, and its fail's way out", async () => {
    expect((await games("check", { slug: "planted" }, READER)).structuredContent["counts"]).toEqual({ locked: 0, timed: 0, once: 0, checks: 0, live: 0, conditionalLines: 0 });
    const roll = screen("s-1", [go("dash", "s-9", { once: true, check: { stat: "n", target: 7, fail: { to: "s-2", sets: [{ flag: "key", op: "set", value: true }] } } }), go("wait", "s-2", { when: key(true), closedNote: "The gate is shut." })], {
      timer: { seconds: 8, choiceId: "wait" },
      live: { roleId: "ada", goal: "Get the name.", turnsMax: 4, facts: [{ text: "She saw the cart.", secret: true, revealWhen: key(true) }] },
    });
    await made("levers", [roll, screen("s-2", [go("on", "s-9")]), out], { roles: [{ id: "ada", name: "Ada", card: "a" }], mechanics: { checks: { dice: "2d6", odds: "words", bands: [{ upTo: 0.5, word: "risky" }, { upTo: 1, word: "likely" }] }, live: { turnsMax: 4 } } });
    expect((await games("check", { slug: "levers" }, READER)).structuredContent["counts"]).toEqual({ locked: 1, timed: 1, once: 1, checks: 1, live: 1, conditionalLines: 0 });
    const read = (await games("read", { slug: "levers" }, READER)).structuredContent;
    expect(read["mechanics"]).toMatchObject({ live: { turnsMax: 4 } });
    const outline = read["outline"] as { id: string; check?: true; live?: true; to: string[]; reads?: string[]; writes?: string[] }[];
    expect(outline[0]).toMatchObject({ id: "s-1", check: true, live: true, to: ["s-9", "s-2", "s-2"], reads: ["key", "n"], writes: ["key"] });
    expect(outline[1]?.check).toBeUndefined();
    expect(outline[1]?.live).toBeUndefined();
  });
});
