// A GAME'S REVISIONS THROUGH THE STORE (tiger games-making C2): every write that changes the game leaves a row beside game.json
// naming who wrote it - the owner's Server Action, the agent's op, an import - with the before-image of what moved; the room's
// actions list the rows, read one in story words and revert it (the owner's alone), the revert a row of its own and itself
// revertible; a file comes in as one `import` row with a fresh stamp; the history folds past its cap. Over a temp games
// folder with the session stubbed; nothing opens foundry-out or the engine material.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-revs-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_PRODUCE_SIDE"] = "real";
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});
const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const TOKEN = { kind: "cli-token", uid: "token:t-1", tokenId: "t-1", name: "game-agent", scope: "act" };
const who = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Choice, Game, Screen } from "@gt/domain/game";

import { revertRevisionAction, revisionDiffAction, revisionsAction } from "../../app/(studio)/games/[slug]/_actions/revisions.ts";
import { setMechanicsAction } from "../../app/(studio)/games/[slug]/_actions/rules.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { readRevisions, REVS_MAX } from "../../lib/games/history.ts";
import { stage } from "../../lib/games/staging.ts";
import { gameDir, importGame, mutateGame, ownedOf, readGame } from "../../lib/games/store.ts";

const AT = "2026-12-09T10:00:00.000Z";
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: ["ada"], lines: [{ id: "l-1", roleId: "ada", text: "Cold.", takes: [] }], choices, ...extra });
const BASE: Game = {
  slug: "ferry",
  title: "Ferry",
  concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
  start: "s-1",
  flags: [{ name: "letter_opened", type: "bool", initial: false }],
  roles: [{ id: "ada", name: "Ada", card: "A pilot." }],
  locations: [{ id: "dock", name: "Dock", card: "Wet." }],
  screens: [screen("s-1", [go("a", "s-2"), go("b", "s-3")]), screen("s-2", [go("c", "s-3")]), screen("s-3", [], { ending: { kind: "good", name: "Dawn" } })],
  createdAt: AT,
  updatedAt: AT,
};
const FIX: Game = { ...BASE, screens: [screen("s-1", [go("a", "s-4"), go("b", "s-3")]), BASE.screens[1] as Screen, BASE.screens[2] as Screen, screen("s-4", [go("d", "s-3")])] };

const dir = (): string => path.join(ROOT, "games", "ferry");
function seed(g: Game = BASE): void {
  rmSync(dir(), { recursive: true, force: true });
  mkdirSync(dir(), { recursive: true });
  writeFileSync(path.join(dir(), "game.json"), JSON.stringify(g));
}
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);
const rows = async () => readRevisions(gameDir("ferry"));
const must = <T,>(r: { ok: true; value: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
};

const AGENT: Agent = { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: { kind: "agent", id: "game-agent" } };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
async function games(op: string, args: Record<string, unknown>): Promise<{ isError?: boolean }> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op, ...args } } }, { agent: AGENT, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: { isError?: boolean } }).result;
}

beforeEach(() => {
  who.current = OWNER;
  seed();
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("every write leaves a row naming who", () => {
  it("the owner's act, the agent's op, an import; a write that changes nothing leaves none", async () => {
    expect(wire(await setMechanicsAction({ slug: "ferry", patch: { counters: { notices: true } } }))).toBe("accepted");
    expect((await games("write", { slug: "ferry", screens: [screen("s-2", [go("c", "s-3")], { happens: "Rain." })] })).isError).toBeUndefined();
    must(await importGame({ ...FIX, mechanics: (await readGame("ferry")).mechanics, screens: FIX.screens.map((s) => (s.id === "s-2" ? { ...s, happens: "Rain." } : s)) }, { by: { kind: "import", act: "fix.json" } }));
    must(await mutateGame("ferry", (g) => ({ ok: true, value: g }), { by: { kind: "owner", act: "nothing" } }));
    const r = await rows();
    expect(r.map((x) => [x.n, x.by?.kind, x.by?.act])).toEqual([
      [1, "owner", "set mechanics"],
      [2, "agent", "write"],
      [3, "import", "fix.json"],
    ]);
    expect(r[1]?.screens).toEqual([{ id: "s-2", was: { happens: "On s-2." } }]);
    const listed = must(await revisionsAction({ slug: "ferry" }));
    expect(listed.map((x) => x.words)).toEqual(["+s-4, s-1 choices", "s-2 happens", "mechanics"]);
  });
  it("an import stamps the game afresh, and brings a game the store never held in as its first row", async () => {
    const before = await readGame("ferry");
    const saved = must(await importGame({ ...FIX, updatedAt: before.updatedAt }));
    expect(saved.game.updatedAt > before.updatedAt).toBe(true);
    const other = must(await importGame({ ...BASE, slug: "barge", updatedAt: AT }));
    expect(other.game.updatedAt > AT).toBe(true);
    expect((await readRevisions(gameDir("barge"))).map((x) => [x.n, x.created, x.by?.kind])).toEqual([[1, true, "import"]]);
  });
});

describe("the owner reverts a revision", () => {
  it("reads it in story words, reverts it, and reverts the revert under a fresh id", async () => {
    must(await importGame(FIX));
    const diff = must(await revisionDiffAction({ slug: "ferry", n: 1 }));
    expect(diff.screens.map((s) => [s.id, s.change, s.marks.map((m) => m.text)])).toEqual([
      ["s-1", "changed", ["“Go a” now leads to s-4, was s-2"]],
      ["s-4", "added", ["1 lines; “Go d” → s-3"]],
    ]);
    const done = must(await revertRevisionAction({ slug: "ferry", n: 1 }));
    expect(done.refused).toEqual([]);
    let g = await readGame("ferry");
    expect(g.screens.map((s) => s.id)).toEqual(["s-1", "s-2", "s-3"]);
    expect(g.screens[0]).toEqual(BASE.screens[0]);
    expect(g.retired).toEqual(["s-4"]);
    const again = must(await revertRevisionAction({ slug: "ferry", n: 2 }));
    expect(again.renamed).toEqual({ "s-4": "s-5" });
    g = await readGame("ferry");
    expect(g.screens.find((s) => s.id === "s-1")?.choices[0]?.to).toBe("s-5");
    expect(g.screens.find((s) => s.id === "s-5")?.choices).toEqual(FIX.screens[3]?.choices);
    expect((await rows()).map((x) => x.by?.act)).toEqual(["file", "revert #1", "revert #2"]);
  });
  it("is refused to an agent, against a stale stamp, and on a revision a later one overwrote whole", async () => {
    must(await importGame(FIX));
    who.current = TOKEN;
    expect(wire(await revertRevisionAction({ slug: "ferry", n: 1 }))).toMatch(/^refused: a revision is reverted by the game's owner/);
    who.current = OWNER;
    expect(wire(await revertRevisionAction({ slug: "ferry", n: 1, expectUpdatedAt: AT }))).toMatch(/^conflict/);
    must(await mutateGame("ferry", (g) => ({ ok: true, value: { ...g, screens: g.screens.map((s) => (s.id === "s-1" ? { ...s, choices: [go("a", "s-3")] } : s.id === "s-4" ? { ...s, title: "Four" } : s)) } })));
    expect(wire(await revertRevisionAction({ slug: "ferry", n: 1 }))).toBe("conflict: #1: every screen and key it changed was changed again later - s-1 (#2), s-4 (#2)");
    expect(wire(await revertRevisionAction({ slug: "ferry", n: 9 }))).toMatch(/^not-found/);
  });
});

describe("the owner's marks follow a revert", () => {
  it("a staging act reverted takes its mark with it, and the revert of the revert gives both back", async () => {
    must(await stage("ferry", { on: "screen", id: "s-2", field: "mood" }, "night", { by: { kind: "owner", act: "stage" } }));
    expect(await ownedOf(await readGame("ferry"))).toEqual(["screen/s-2/mood"]);
    expect((await rows()).at(-1)?.own).toEqual({ added: ["screen/s-2/mood"] });
    must(await revertRevisionAction({ slug: "ferry", n: 1 }));
    let g = await readGame("ferry");
    expect(g.screens[1]?.staging).toBeUndefined();
    expect(await ownedOf(g)).toEqual([]);
    must(await revertRevisionAction({ slug: "ferry", n: 2 }));
    g = await readGame("ferry");
    expect(g.screens[1]?.staging).toEqual({ mood: "night" });
    expect(await ownedOf(g)).toEqual(["screen/s-2/mood"]);
    expect(must(await revisionsAction({ slug: "ferry" })).map((x) => x.words)).toEqual(["s-2 staging + marked screen/s-2/mood", "s-2 staging + unmarked screen/s-2/mood", "s-2 staging + marked screen/s-2/mood"]);
  });
});

describe("the cap", () => {
  it(`folds the oldest rows past ${REVS_MAX}, and the history stays small beside the game`, async () => {
    for (let i = 0; i <= REVS_MAX; i += 1) must(await mutateGame("ferry", (g) => ({ ok: true, value: { ...g, screens: g.screens.map((s) => (s.id === "s-2" ? { ...s, happens: `Take ${i}.` } : s)) } }), { by: { kind: "owner", act: "stage" } }));
    const r = await rows();
    expect(r.length).toBeLessThanOrEqual(REVS_MAX);
    expect(r[0]).toMatchObject({ n: 1, folded: REVS_MAX + 1 - r.length + 1, screens: [{ id: "s-2", was: { happens: "On s-2." } }] });
    expect(statSync(path.join(dir(), "revs.jsonl")).size).toBeLessThan(250 * REVS_MAX);
    expect(JSON.parse(readFileSync(path.join(dir(), "game.json"), "utf8")).screens[1].happens).toBe(`Take ${REVS_MAX}.`);
  }, 60_000);
});
