// WHAT THE SEARCH READS OF A CHOICE, SERVED (tiger C3): the room's check and `gt_games check` over a temp games folder with the
// session stubbed - a planted re-do and a planted echo come back as readings with walks that play and as warnings among the
// findings; the owner settles one as written beside the game (settled.json, never game.json), and it leaves the findings
// and stays among the readings marked settled; an agent's token, a key naming no choice and another device's game are
// refused; a settled.json that does not read stops the check in its own words. Nothing opens foundry-out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-readings-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_PRODUCE_SIDE"] = "real";
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});
const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const AGENT = { kind: "cli-token", uid: "token:t-1", tokenId: "t-1", name: "game-agent", scope: "act" };
const who = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Choice, Game, Screen } from "@gt/domain/game";

import { settleReadingAction } from "../../app/(studio)/games/[slug]/_actions/readings.ts";
import { checkGameAction } from "../../app/(studio)/games/[slug]/_actions/staging.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";

const AT = "2026-12-09T10:00:00.000Z";
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: [], lines: [], choices, ...extra });
const opened = { flag: "opened", op: "eq", value: true } as const;

function seed(extra: Partial<Game> = {}): void {
  const g: Game = {
    slug: "letter",
    title: "Letter",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
    start: "s-1",
    flags: [{ name: "opened", type: "bool", initial: false }, { name: "doubt", type: "int", initial: 0 }],
    roles: [],
    locations: [{ id: "dock", name: "Dock", card: "Wet." }],
    screens: [
      // The desk: steam the letter, and it comes back still open with steam still offered.
      screen("s-1", [go("steam", "s-2", { sets: [{ flag: "opened", op: "set", value: true }] }), go("sealed", "s-3")]),
      screen("s-2", [], { next: [{ id: "back", to: "s-1" }] }),
      // Pray or plot: plotting adds doubt that nothing reads.
      screen("s-3", [go("pray", "s-4"), go("plot", "s-4", { sets: [{ flag: "doubt", op: "add", value: 1 }] })]),
      screen("s-4", [go("read", "s-5", { when: opened }), go("give", "s-6")]),
      screen("s-5", [], { ending: { kind: "good", name: "Read" } }),
      screen("s-6", [], { ending: { kind: "bad", name: "Given" } }),
    ],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

const WRITER: Agent = { name: "writer", scope: "act", who: { who: "writer", kind: "agent" }, actor: { kind: "agent", id: "writer" } };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
async function check(): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op: "check", slug: "letter" } } }, { agent: WRITER, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: ToolOut }).result;
}
const warnings = (o: ToolOut): unknown[] => (o.structuredContent["findings"] as { kind: string; at?: string }[]).filter((f) => f.kind === "re-done" || f.kind === "echo").map((f) => `${f.kind} ${f.at ?? ""}`);
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);
const game = (): string => readFileSync(path.join(ROOT, "games", "letter", "game.json"), "utf8");
const sidecar = path.join(ROOT, "games", "letter", "settled.json");

beforeEach(() => {
  who.current = OWNER;
  rmSync(path.join(ROOT, "games"), { recursive: true, force: true });
  seed();
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("the readings, served", () => {
  it("gt_games check answers re-done, echo and decides with walks, and the two as warnings", async () => {
    const r = await check();
    expect(r.structuredContent["readings"]).toEqual({
      redone: [{ screenId: "s-1", choiceId: "steam", positions: 1, open: 2, picks: ["steam"] }],
      echoes: [{ screenId: "s-3", choiceId: "pray", sibling: "plot", positions: 2, picks: ["sealed"] }],
      decides: ["s-1/steam", "s-1/sealed", "s-4/read", "s-4/give"],
      weighed: 6,
    });
    expect(warnings(r)).toEqual(["re-done steam", "echo pray|plot"]);
  });
  it("the owner settles one as written beside the game: it leaves the findings and stays a reading, marked", async () => {
    const before = game();
    expect(wire(await settleReadingAction({ slug: "letter", key: "re-done:s-1/steam", on: true }))).toBe("accepted");
    expect(game()).toBe(before);
    expect(JSON.parse(readFileSync(sidecar, "utf8"))).toEqual({ v: 1, marks: ["re-done:s-1/steam"] });
    const r = await check();
    expect(warnings(r)).toEqual(["echo pray|plot"]);
    expect((r.structuredContent["readings"] as { redone: unknown[] }).redone).toEqual([expect.objectContaining({ choiceId: "steam", settled: true })]);
    const room = await checkGameAction({ slug: "letter" });
    expect(room.ok && room.value.settled).toEqual(["re-done:s-1/steam"]);
    expect(room.ok && room.value.readings.echoes.map((e) => e.sibling)).toEqual(["plot"]);
    expect(wire(await settleReadingAction({ slug: "letter", key: "re-done:s-1/steam", on: false }))).toBe("accepted");
    expect(warnings(await check())).toEqual(["re-done steam", "echo pray|plot"]);
  });
  it("refuses an agent's token, a key naming no choice and another device's game, and writes nothing", async () => {
    who.current = AGENT;
    expect(wire(await settleReadingAction({ slug: "letter", key: "re-done:s-1/steam", on: true }))).toMatch(/^refused: .*owner/);
    who.current = OWNER;
    expect(wire(await settleReadingAction({ slug: "letter", key: "echo:s-3/pray|kneel", on: true }))).toBe("not-found: s-3 has no choice kneel");
    expect(wire(await settleReadingAction({ slug: "letter", key: "steam", on: true }))).toBe("invalid: `steam` names no reading");
    seed({ readOnly: { owner: "dev-abc", at: AT } });
    expect(wire(await settleReadingAction({ slug: "letter", key: "re-done:s-1/steam", on: true }))).toBe("refused: letter is read-only here: the device dev-abc owns it");
    expect(existsSync(sidecar)).toBe(false);
  });
  it("a settled.json that does not read stops the check in its own words", async () => {
    writeFileSync(sidecar, "{ not json");
    expect((await check()).isError).toBe(true);
    const room = await checkGameAction({ slug: "letter" });
    expect(wire(room)).toMatch(/^invalid: letter\/settled\.json is not valid JSON/);
  });
});
