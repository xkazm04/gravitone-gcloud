// THE OWNER STAGES A GAME (spark game-engine WP-E): the room's Server Actions over temp stores with the session stubbed - each act by
// the owner, refused to an agent, refused on another device's game - and what the owner set standing through every
// other writer: the agent's `write` and `stage`, a whole-game write, a branch kept. Nothing opens foundry-out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-staging-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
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

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Choice, Game, Screen } from "@gt/domain/game";
import type { StagingSpot } from "@gt/domain/gameOwned";
import type { Searched } from "@gt/domain/gameSearch";

import type { HandBackInput, StageInput } from "../../app/(studio)/games/[slug]/_actions/inputs.ts";
import { checkGameAction, dropWalkAction, handBackAction, keepWalkAction, keptTakesAction, stageAction } from "../../app/(studio)/games/[slug]/_actions/staging.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { keepBranch } from "../../lib/games/acts.ts";
import { searchGame } from "../../lib/games/check.ts";
import { ownedOf, readGame, writeGame } from "../../lib/games/store.ts";
import { closeKernel } from "../../lib/kernelStore.ts";
import { withStore } from "../../lib/sound/store.ts";
import { createTakeTx, patchTakeTx } from "../../lib/sound/takes.ts";

const AT = "2026-12-08T10:00:00.000Z";
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: ["ada"], lines: [{ id: "l-1", roleId: "ada", text: "Cold.", takes: [] }, { id: "l-2", roleId: "narrator", text: "It was.", takes: [] }], choices, ...extra });
const END = screen("s-3", [], { ending: { kind: "good", name: "Dawn" } });

function seed(extra: Partial<Game> = {}): void {
  const g: Game = {
    slug: "ferry",
    title: "Ferry",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
    start: "s-1",
    flags: [{ name: "key", type: "bool", initial: false }],
    roles: [{ id: "ada", name: "Ada", card: "A pilot." }],
    locations: [{ id: "dock", name: "Dock", card: "Wet." }],
    screens: [screen("s-1", [go("a", "s-2"), go("b", "s-3")]), screen("s-2", [go("c", "s-3", { when: { flag: "key", op: "eq", value: true } })]), END],
    tracks: [
      { id: "tide", name: "Tide", kind: "music", blobSha: "a".repeat(64), takeId: "t-1", seconds: 12 },
      { id: "bell", name: "Bell", kind: "sfx", blobSha: "b".repeat(64), takeId: "t-2", seconds: 1 },
    ],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

const file = (): string => readFileSync(path.join(ROOT, "games", "ferry", "game.json"), "utf8");
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);
const at = (id: string, field: "enter" | "mood" | "weather" | "music" | "sfx"): Extract<StagingSpot, { on: "screen" }> => ({ on: "screen", id, field });
const set = (spot: StageInput["spot"], value: string | null) => stageAction({ slug: "ferry", spot, value });
const back = (spot: HandBackInput["spot"]) => handBackAction({ slug: "ferry", spot });
const owned = async (): Promise<readonly string[]> => ownedOf(await readGame("ferry"));
const of = async (id: string): Promise<Screen | undefined> => (await readGame("ferry")).screens.find((s) => s.id === id);

const WRITER: Agent = { name: "writer", scope: "act", who: { who: "writer", kind: "agent" }, actor: { kind: "agent", id: "writer" } };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
type ToolOut = { isError?: boolean; content?: unknown; structuredContent: Record<string, unknown> };
async function games(op: string, args: Record<string, unknown>): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op, slug: "ferry", ...args } } }, { agent: WRITER, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: ToolOut }).result;
}

beforeEach(() => {
  who.current = OWNER;
  rmSync(path.join(ROOT, "games"), { recursive: true, force: true });
  seed();
});
afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("staging from the room", () => {
  it("sets a field of a screen, a line and a location, and marks each as the owner's", async () => {
    expect(wire(await set(at("s-1", "mood"), "dream"))).toBe("accepted");
    expect(wire(await set({ on: "line", screenId: "s-1", id: "l-1", field: "pose" }, "angry"))).toBe("accepted");
    expect(wire(await set({ on: "location", id: "dock", field: "music" }, "tide"))).toBe("accepted");
    expect((await of("s-1"))?.staging).toEqual({ mood: "dream" });
    expect((await of("s-1"))?.lines[0]?.pose).toBe("angry");
    expect((await readGame("ferry")).locations[0]?.music).toBe("tide");
    expect([...(await owned())].sort()).toEqual(["line/s-1/l-1/pose", "location/dock/music", "screen/s-1/mood"]);
  });

  it("refuses a track the game has not, one of the other kind, a narrator's pose and a word no field takes", async () => {
    const before = file();
    expect(wire(await set(at("s-1", "music"), "storm"))).toBe("refused: ferry has no track storm");
    expect(wire(await set(at("s-1", "music"), "bell"))).toMatch(/^refused: bell is a sfx track/);
    expect(wire(await set({ on: "line", screenId: "s-1", id: "l-2", field: "pose" }, "glad"))).toMatch(/^refused: .*narrator/);
    expect(wire(await set(at("s-1", "mood"), "purple"))).toMatch(/^invalid/);
    expect(wire(await set(at("s-9", "mood"), "dream"))).toMatch(/^not-found/);
    expect(file()).toBe(before);
    expect(await owned()).toEqual([]);
    expect(wire(await set(at("s-1", "music"), "none"))).toBe("accepted");
  });

  it("refuses every write to an agent's token and on another device's game, and writes nothing", async () => {
    const writes = [
      () => set(at("s-1", "mood"), "dream"),
      () => back(at("s-1", "mood")),
      () => keepWalkAction({ slug: "ferry", name: "w", picks: ["b"], screenId: "s-3" }),
      () => dropWalkAction({ slug: "ferry", id: "walk-1" }),
    ];
    const walk = { id: "walk-1", name: "out", picks: ["b"], expect: { screen: "s-3" } };
    seed({ tests: [walk] });
    let before = file();
    who.current = AGENT;
    for (const w of writes) expect(wire(await w())).toMatch(/^refused: .*owner/);
    expect(file()).toBe(before);
    who.current = OWNER;
    seed({ tests: [walk], readOnly: { owner: "dev-abc", at: AT } });
    before = file();
    for (const w of writes) expect(wire(await w())).toBe("refused: ferry is read-only here: the device dev-abc owns it");
    expect(file()).toBe(before);
  });

  it("lists kept takes alone", async () => {
    await withStore(async (tx) => {
      for (const title of ["kept tide", "unjudged tide"]) {
        const { take } = await createTakeTx(tx, { kind: "music", title, provider: "local", op: "manual", origin: "import", prompt: "x", durationS: 12 }, { bytes: new Uint8Array([1]), mime: "audio/mpeg", name: "t.mp3" });
        if (title === "kept tide") await patchTakeTx(tx, take.id, { verdict: "kept" });
      }
    });
    const r = await keptTakesAction({ slug: "ferry" });
    expect(r.ok && r.value.map((t) => [t.name, t.kind, t.seconds])).toEqual([["kept tide", "music", 12]]);
  });
});

describe("what the owner set stands", () => {
  it("through the agent's write, which is told what it did not move", async () => {
    await set(at("s-1", "mood"), "dream");
    await set(at("s-1", "weather"), null);
    const { lines: _l, ...s1 } = screen("s-1", [go("a", "s-2"), go("b", "s-3")]);
    const r = await games("write", { screens: [{ ...s1, title: "Rewritten", lines: [{ id: "l-1", roleId: "ada", text: "Colder." }], staging: { mood: "danger", weather: "rain", enter: "fade" } }] });
    expect(r.isError, JSON.stringify(r.content)).not.toBe(true);
    expect([...(r.structuredContent["keptForOwner"] as string[])].sort()).toEqual(["screen/s-1/mood", "screen/s-1/weather"]);
    const s = await of("s-1");
    expect(s?.title).toBe("Rewritten");
    // Cleared by the owner is the owner's word too.
    expect(s?.staging).toEqual({ mood: "dream", enter: "fade" });
  });

  it("through the agent's stage, which moves the rest and leaves lines and choices alone", async () => {
    await set(at("s-1", "mood"), "dream");
    const before = await of("s-1");
    const r = await games("stage", { screens: [{ id: "s-1", mood: "danger", enter: "fade", lines: [{ id: "l-1", pose: "afraid", beat: "shake" }] }], locations: [{ id: "dock", weather: "rain" }] });
    expect(r.isError, JSON.stringify(r.content)).not.toBe(true);
    expect(r.structuredContent["keptForOwner"]).toEqual(["screen/s-1/mood"]);
    expect(r.structuredContent["moved"]).toBe(4);
    const s = await of("s-1");
    expect(s?.staging).toEqual({ mood: "dream", enter: "fade" });
    expect(s?.choices).toEqual(before?.choices);
    expect(s?.lines[0]).toEqual({ ...before?.lines[0], pose: "afraid", beat: "shake" });
    await games("stage", { screens: [{ id: "s-1", enter: null }] });
    expect((await of("s-1"))?.staging).toEqual({ mood: "dream" });
    expect((await games("stage", { screens: [{ id: "s-9", enter: "fade" }] })).isError).toBe(true);
    expect((await games("stage", {})).isError).toBe(true);
    expect((await games("read", {})).structuredContent["owned"]).toEqual(["screen/s-1/mood"]);
  });

  it("through a whole-game write and a branch kept over the screen", async () => {
    await set(at("s-1", "mood"), "dream");
    const g = await readGame("ferry");
    await writeGame({ ...g, screens: g.screens.map(({ staging: _s, ...s }) => s) });
    expect((await of("s-1"))?.staging).toEqual({ mood: "dream" });
    const option = [screen("s-1", [go("a", "s-2"), go("b", "s-3"), go("d", "s-4")], { staging: { mood: "danger" } }), screen("s-4", [], { ending: { kind: "bad", name: "Sunk" } })];
    const h = await readGame("ferry");
    await writeGame({ ...h, proposals: [{ id: "p-1", from: "s-1", options: [option, option, option] }] });
    const kept = await keepBranch("ferry", "p-1", [0]);
    expect(kept.ok, JSON.stringify(kept)).toBe(true);
    const s = await of("s-1");
    expect(s?.choices.map((c) => c.id)).toContain("d");
    expect(s?.staging).toEqual({ mood: "dream" });
  });

  it("until it is handed back, and not past its line or the line's speaker", async () => {
    await set(at("s-1", "mood"), "dream");
    expect(wire(await back(at("s-1", "mood")))).toBe("accepted");
    expect((await of("s-1"))?.staging).toEqual({ mood: "dream" });
    await games("stage", { screens: [{ id: "s-1", mood: "danger" }] });
    expect((await of("s-1"))?.staging).toEqual({ mood: "danger" });
    await set({ on: "line", screenId: "s-1", id: "l-1", field: "pose" }, "angry");
    const g = await readGame("ferry");
    await writeGame({ ...g, screens: g.screens.map((s) => (s.id === "s-1" ? { ...s, lines: s.lines.map((l) => (l.id === "l-1" ? { id: l.id, roleId: "narrator", text: l.text, takes: [] } : l)) } : s)) });
    expect(await owned()).toEqual([]);
  });
});

describe("walks and the search", () => {
  it("keeps a walk a player can take, once, refuses one nobody can, and drops it", async () => {
    const r = await keepWalkAction({ slug: "ferry", name: "straight out", picks: ["b"], screenId: "s-3" });
    expect(r.ok && r.value.id).toBe("walk-1");
    expect((await readGame("ferry")).tests).toEqual([{ id: "walk-1", name: "straight out", picks: ["b"], expect: { screen: "s-3" } }]);
    expect(wire(await keepWalkAction({ slug: "ferry", name: "again", picks: ["b"], screenId: "s-3" }))).toMatch(/^conflict/);
    expect(wire(await keepWalkAction({ slug: "ferry", name: "by a closed door", picks: ["a", "c"], screenId: "s-3" }))).toMatch(/^refused: played from the start/);
    expect(wire(await dropWalkAction({ slug: "ferry", id: "walk-1" }))).toBe("accepted");
    expect((await readGame("ferry")).tests).toBeUndefined();
  });

  it("answers the stuck state with the picks that lead there", async () => {
    const r = await checkGameAction({ slug: "ferry" });
    expect(r.ok && { complete: r.value.complete, stuck: r.value.stuck, endings: r.value.endings.map((e) => e.screenId), updatedAt: r.value.updatedAt }).toEqual({ complete: true, stuck: [{ screenId: "s-2", picks: ["a"] }], endings: ["s-3"], updatedAt: AT });
  });

  it("runs one search at a time: the same game joins it, another waits, a failure blocks nobody", async () => {
    const g = await readGame("ferry");
    const open: { readonly end: (fail?: boolean) => void; readonly slug: string }[] = [];
    const run = (x: Game): Promise<Searched> => new Promise((ok_, no) => open.push({ slug: x.slug, end: (fail) => (fail === true ? no(new Error("out of memory")) : ok_({ complete: true, states: 1, endings: [], stuck: [], unreached: [], neverOffered: [], readings: { redone: [], echoes: [] }, promises: [] })) }));
    const turn = (): Promise<void> => new Promise((r) => setImmediate(r));
    const a = searchGame(g, 10, run);
    const b = searchGame(g, 10, run);
    const c = searchGame({ ...g, title: `${g.title} II` }, 10, run);
    // Joined by content (tiger S1): a new stamp on the same game is the same search.
    expect(searchGame({ ...g, updatedAt: "2026-12-08T11:00:00.000Z" }, 10, run)).toBe(a);
    const failed = expect(a).rejects.toThrow("out of memory");
    expect(b).toBe(a);
    await turn();
    expect(open).toHaveLength(1);
    open[0]?.end(true);
    await failed;
    await turn();
    expect(open).toHaveLength(2);
    open[1]?.end();
    expect((await c).complete).toBe(true);
    const again = searchGame(g, 10, run);
    await turn();
    expect(open).toHaveLength(3);
    open[2]?.end();
    await again;
  });
});
