// A PROPOSAL AUDITIONED THROUGH THE ROOM'S ACTIONS AND THE AGENT'S DOOR (tiger games-making S1, P19's checks): three options with
// one first title told apart by what a player first hears; an option that strands shows the stuck screen with a walk that plays;
// two options giving one choice different content answer Keep's sentence before Keep; auditioning writes nothing - game.json
// byte-identical, no history row; Keep from the audition writes what was auditioned, and the search after Keep is the preview's;
// a game that moved on since the audition refuses Keep; propose_branches answers each option's delta, and a pair's when asked or when its
// two options touch one choice. Over a temp
// games folder with the session stubbed; nothing opens foundry-out or the engine material.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-audition-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_PRODUCE_SIDE"] = "real";
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});
const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const who = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Choice, Game, Screen } from "@gt/domain/game";
import { asIf } from "@gt/domain/gameAsIf";
import { playPicks } from "@gt/domain/gameExplore";
import { hereOf } from "@gt/domain/gamePlay";

import { auditionAction, keepAuditionedAction } from "../../app/(studio)/games/[slug]/_actions/audition.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { searchGame } from "../../lib/games/check.ts";
import { mutateGame, readGame } from "../../lib/games/store.ts";

const AT = "2026-12-09T10:00:00.000Z";
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const say = (id: string, text: string) => ({ id, roleId: "ada", text, takes: [] });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: ["ada"], lines: [say("l-1", `At ${id}.`)], choices, ...extra });
const end = (id: string, name: string): Screen => screen(id, [], { ending: { kind: "good", name } });

// Three options from s-2, each opening on a screen titled "The Reunion", each with its own payoff line.
const reunion = (id: string, words: string, extra: Partial<Screen> = {}): Screen => screen(id, [go("on", "s-9")], { title: "The Reunion", lines: [say("l-1", words)], ...extra });
const OPTIONS: readonly (readonly Screen[])[] = [
  [screen("s-2", [go("meet", "s-10"), go("leave", "s-9")]), reunion("s-10", "You kept the letter.")],
  [screen("s-2", [go("meet", "s-11"), go("leave", "s-9")]), reunion("s-11", "You burned it.", { choices: [] })],
  [screen("s-2", [go("meet", "s-12", { label: "Meet her at the pier" }), go("leave", "s-9")]), reunion("s-12", "You never came.")],
];
const BASE: Game = {
  slug: "ferry",
  title: "Ferry",
  concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
  start: "s-1",
  flags: [],
  roles: [{ id: "ada", name: "Ada", card: "A pilot." }],
  locations: [{ id: "dock", name: "Dock", card: "Wet." }],
  screens: [screen("s-1", [go("go", "s-2")]), screen("s-2", [go("meet", "s-3"), go("leave", "s-9")]), screen("s-3", [go("on", "s-9")]), end("s-9", "Dawn")],
  proposals: [{ id: "bp-1", from: "s-2", options: OPTIONS }],
  createdAt: AT,
  updatedAt: AT,
};

const dir = (): string => path.join(ROOT, "games", "ferry");
const file = (): string => path.join(dir(), "game.json");
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);
const must = <T,>(r: { ok: true; value: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
};
const essence = (x: { endings: readonly { screenId: string }[]; stuck: readonly { screenId: string }[]; unreached: readonly string[]; neverOffered: readonly string[] }) => ({
  endings: x.endings.map((w) => w.screenId).sort(),
  stuck: x.stuck.map((w) => w.screenId).sort(),
  unreached: [...x.unreached].sort(),
  neverOffered: [...x.neverOffered].sort(),
});

beforeEach(() => {
  who.current = OWNER;
  rmSync(dir(), { recursive: true, force: true });
  mkdirSync(dir(), { recursive: true });
  writeFileSync(file(), JSON.stringify(BASE));
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("the audition", () => {
  it("tells three options with one first title apart by what the player first hears, and writes nothing", async () => {
    const bytes = readFileSync(file());
    const heard = await Promise.all([0, 1, 2].map(async (k) => must(await auditionAction({ slug: "ferry", proposalId: "bp-1", kept: [k] }))));
    expect(heard.map((h) => h.first?.find((f) => f.screenId === "s-2" && f.choiceId === "meet")?.after?.text)).toEqual(["You kept the letter.", "You burned it.", "You never came."]);
    expect(heard.map((h) => h.first?.find((f) => f.screenId === "s-1")?.after?.text ?? "same")).toEqual(["same", "same", "Meet her at the pier · Go leave"]);
    expect(heard[0]?.from).toEqual({ picks: ["go"], to: "s-2" });
    expect(readFileSync(file()).equals(bytes)).toBe(true);
    expect(existsSync(path.join(dir(), "revs.jsonl"))).toBe(false);
  });
  it("shows the screen an option strands at, with a walk that plays there", async () => {
    const h = must(await auditionAction({ slug: "ferry", proposalId: "bp-1", kept: [1] }));
    expect(h.delta?.stuck.added.map((w) => w.screenId)).toEqual(["s-11"]);
    const w = h.delta?.stuck.added[0];
    const cut = asIf(BASE, { proposal: "bp-1", kept: [1] });
    if (!cut.ok || w === undefined) throw new Error("no cut");
    expect(hereOf(playPicks(cut.value, w.picks, "end", w.fails)?.walk ?? [])?.screen).toBe("s-11");
    expect(h.delta?.unreached.added).toEqual(["s-3"]);
  });
  it("answers Keep's own sentence for two options that give one choice different content", async () => {
    const h = must(await auditionAction({ slug: "ferry", proposalId: "bp-1", kept: [0, 2] }));
    expect(h.conflict).toBe("two kept options give s-2 a different choice meet; keep one of them");
    expect(h.delta).toBeUndefined();
    expect(wire(await keepAuditionedAction({ slug: "ferry", proposalId: "bp-1", kept: [0, 2], expectUpdatedAt: AT }))).toBe(`conflict: ${h.conflict}`);
  });
  it("keeps what was auditioned: the search after Keep is the preview's", async () => {
    const h = must(await auditionAction({ slug: "ferry", proposalId: "bp-1", kept: [0] }));
    const cut = asIf(BASE, { proposal: "bp-1", kept: [0] });
    if (!cut.ok) throw new Error(cut.error.message);
    const preview = await searchGame(cut.value);
    must(await keepAuditionedAction({ slug: "ferry", proposalId: "bp-1", kept: [0], expectUpdatedAt: h.base }));
    const kept = await readGame("ferry");
    expect(kept.screens).toEqual(cut.value.screens);
    expect(essence(await searchGame(kept))).toEqual(essence(preview));
    expect(h.delta?.unreached.added).toEqual(["s-3"]);
  });
  it("refuses Keep on a game that moved on since the audition", async () => {
    const h = must(await auditionAction({ slug: "ferry", proposalId: "bp-1", kept: [0] }));
    must(await mutateGame("ferry", (g) => ({ ok: true, value: { ...g, title: "Ferry II" } })));
    expect(wire(await keepAuditionedAction({ slug: "ferry", proposalId: "bp-1", kept: [0], expectUpdatedAt: h.base }))).toMatch(/^conflict: ferry changed at/);
  });
});

describe("propose_branches", () => {
  const AGENT: Agent = { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: { kind: "agent", id: "game-agent" } };
  const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
  const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
  type Answer = { auditions: { options: number[]; conflict?: string; delta?: { stuck: { added: { screenId: string }[] } } }[] };
  const propose = async (options: readonly (readonly Screen[])[], pairs?: boolean): Promise<Answer> => {
    const { proposals: _p, ...bare } = BASE;
    writeFileSync(file(), JSON.stringify(bare));
    const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op: "propose_branches", slug: "ferry", from: "s-2", options, ...(pairs === undefined ? {} : { pairs }) } } }, { agent: AGENT, deps, mode: "family", version: "0.1.0" });
    return ((await r.json()) as { result: { structuredContent: Answer } }).result.structuredContent;
  };
  // Three options that touch three different screens' choices: no pair can conflict.
  const APART: readonly (readonly Screen[])[] = [[screen("s-1", [go("go", "s-2", { label: "Run" })])], [screen("s-3", [go("on", "s-9", { label: "Wait" })])], [screen("s-2", [go("meet", "s-3"), go("leave", "s-9", { label: "Slip away" })])]];
  it("answers each option alone by default, and every pair with pairs: true", async () => {
    expect((await propose(APART)).auditions.map((a) => a.options)).toEqual([[1], [2], [3]]);
    expect((await propose(APART, true)).auditions.map((a) => a.options)).toEqual([[1], [2], [3], [1, 2], [1, 3], [2, 3]]);
  });
  it("reads unasked the pairs whose options touch one choice, with Keep's conflict", async () => {
    const out = await propose(OPTIONS);
    expect(out.auditions.map((a) => [a.options, a.conflict ?? a.delta?.stuck.added.map((w) => w.screenId)])).toEqual([
      [[1], []],
      [[2], ["s-11"]],
      [[3], []],
      [[1, 2], "two kept options give s-2 a different choice meet; keep one of them"],
      [[1, 3], "two kept options give s-2 a different choice meet; keep one of them"],
      [[2, 3], "two kept options give s-2 a different choice meet; keep one of them"],
    ]);
  });
});
