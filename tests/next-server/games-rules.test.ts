// THE OWNER SETS A GAME'S RULES (spark game-mechanics WP-5): the room's setMechanics Server Action over a temp games folder with
// the session stubbed - whole and patched, a mechanic switched off as its key gone, refused to an agent and on another
// device's game, a bad band list refused in the door's words - and the agent's `write` proposing mechanics, which the owner's
// later act overrules. The pure halves (lib/games/mechanics.ts) beside: a patch, and the levers counted. Nothing opens
// foundry-out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-rules-"));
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

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Choice, Game, Screen } from "@gt/domain/game";
import { DEFAULT_BANDS, MECHANIC_TEMPLATES, MECHANICS } from "@gt/domain/gameMechanics";
import { KEYMAP } from "@gt/ui/keymap/bindings";
import { rules, RULES } from "@gt/ui/keymap/rulesBindings";

import { setMechanicsAction } from "../../app/(studio)/games/[slug]/_actions/rules.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { leverCounts, patched } from "../../lib/games/mechanics.ts";
import { readGame } from "../../lib/games/store.ts";

const AT = "2026-12-09T10:00:00.000Z";
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: ["ada"], lines: [{ id: "l-1", roleId: "ada", text: "Cold.", takes: [] }], choices, ...extra });

function seed(extra: Partial<Game> = {}): void {
  const g: Game = {
    slug: "ferry",
    title: "Ferry",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
    start: "s-1",
    flags: [{ name: "nerve", type: "int", initial: 1, min: 0, max: 5 }],
    roles: [{ id: "ada", name: "Ada", card: "A pilot." }],
    locations: [{ id: "dock", name: "Dock", card: "Wet." }],
    screens: [screen("s-1", [go("a", "s-2"), go("b", "s-3")]), screen("s-2", [go("c", "s-3")]), screen("s-3", [], { ending: { kind: "good", name: "Dawn" } })],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

const raw = (): Record<string, unknown> => JSON.parse(readFileSync(path.join(ROOT, "games", "ferry", "game.json"), "utf8")) as Record<string, unknown>;
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);

const AGENT: Agent = { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: { kind: "agent", id: "game-agent" } };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
async function games(op: string, args: Record<string, unknown>): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op, ...args } } }, { agent: AGENT, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: ToolOut }).result;
}

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
beforeEach(() => {
  who.current = OWNER;
  seed();
});

describe("setMechanics, the owner's act", () => {
  it("switches mechanics on whole, patches one, and a mechanic switched off is its key gone", async () => {
    const detective = MECHANIC_TEMPLATES.find((t) => t.id === "detective");
    if (detective === undefined) throw new Error("no detective preset");
    expect(wire(await setMechanicsAction({ slug: "ferry", mechanics: detective.mechanics }))).toBe("accepted");
    expect((await readGame("ferry")).mechanics).toEqual(detective.mechanics);

    expect(wire(await setMechanicsAction({ slug: "ferry", patch: { checks: { dice: "d20", odds: "exact", bands: DEFAULT_BANDS }, live: { turnsMax: 6 } } }))).toBe("accepted");
    const g = await readGame("ferry");
    expect(g.mechanics?.checks).toMatchObject({ dice: "d20", odds: "exact" });
    expect(g.mechanics?.live).toEqual({ turnsMax: 6 });
    expect(g.mechanics?.counters).toEqual(MECHANICS.counters.defaults);

    expect(wire(await setMechanicsAction({ slug: "ferry", patch: { checks: null, live: null, counters: null, flowchart: null } }))).toBe("accepted");
    expect("mechanics" in raw()).toBe(false);
  });

  it("refuses an agent's token, another device's game, a stale stamp and bands the door refuses, writing nothing", async () => {
    const before = raw();
    who.current = TOKEN;
    expect(wire(await setMechanicsAction({ slug: "ferry", patch: { counters: { notices: true } } }))).toMatch(/^refused: the rules set here are the owner's/);
    who.current = OWNER;
    expect(wire(await setMechanicsAction({ slug: "ferry", patch: { counters: { notices: true } }, expectUpdatedAt: "2020-01-01T00:00:00.000Z" }))).toMatch(/^conflict/);
    expect(wire(await setMechanicsAction({ slug: "ferry", patch: { checks: { dice: "2d6", odds: "words", bands: [{ upTo: 0.6, word: "risky" }, { upTo: 0.3, word: "likely" }] } } }))).toMatch(/^invalid/);
    expect(wire(await setMechanicsAction({ slug: "ferry", patch: {} }))).toMatch(/^invalid/);
    expect(raw()).toEqual(before);
    seed({ readOnly: { owner: "desk-2", at: AT } });
    expect(wire(await setMechanicsAction({ slug: "ferry", patch: { counters: { notices: true } } }))).toMatch(/^refused: ferry is read-only here/);
  });
});

describe("the agent proposes mechanics through write", () => {
  it("sets them whole, null clears them, and the owner's later act is what holds", async () => {
    const w = await games("write", { slug: "ferry", mechanics: { counters: { notices: false }, trust: { notices: true } } });
    expect(w.isError).toBeUndefined();
    expect((await readGame("ferry")).mechanics).toEqual({ counters: { notices: false }, trust: { notices: true } });
    expect((await games("read", { slug: "ferry" })).structuredContent["mechanics"]).toEqual({ counters: { notices: false }, trust: { notices: true } });

    expect(wire(await setMechanicsAction({ slug: "ferry", patch: { trust: null } }))).toBe("accepted");
    expect((await readGame("ferry")).mechanics).toEqual({ counters: { notices: false } });

    // A write that does not name mechanics keeps them; a bad one is the door's refusal.
    await games("write", { slug: "ferry", start: "s-1" });
    expect((await readGame("ferry")).mechanics).toEqual({ counters: { notices: false } });
    expect((await games("write", { slug: "ferry", mechanics: { dice: "2d6" } })).isError).toBe(true);

    await games("write", { slug: "ferry", mechanics: null });
    expect("mechanics" in raw()).toBe(false);
    expect("mechanics" in (await games("read", { slug: "ferry" })).structuredContent).toBe(false);
  });
});

describe("the desk's keys", () => {
  it("join the one table once, R opens the desk from the room and the page, and no key is bound twice on the desk", () => {
    for (const b of rules) expect(KEYMAP.rows.filter((r) => r.binding.mode === b.mode && r.binding.verb === b.verb), `${b.mode} ${b.verb}`).toHaveLength(1);
    for (const mode of ["games", "gamepage"]) expect(KEYMAP.rows.filter((r) => r.binding.mode === mode && r.binding.keys.includes("R")), mode).toHaveLength(1);
    const keys = rules.filter((b) => b.mode === RULES).flatMap((b) => b.keys);
    expect(new Set(keys).size).toBe(keys.length);
    expect(MECHANIC_TEMPLATES.length).toBeLessThanOrEqual(9);
  });
});

describe("the pure halves", () => {
  it("a patch keeps what it does not name, and none left on is none at all", () => {
    expect(patched({ counters: { notices: true } }, { flowchart: { marks: true, playFrom: false } })).toEqual({ counters: { notices: true }, flowchart: { marks: true, playFrom: false } });
    expect(patched({ counters: { notices: true } }, { counters: null })).toBeUndefined();
    expect(patched(undefined, {})).toBeUndefined();
  });

  it("counts the levers: a lock needs its note, a hidden choice is no lock", () => {
    const s = screen("s-1", [go("a", "s-2", { when: { flag: "nerve", op: "gt", value: 2 }, closedNote: "Not yet." }), go("b", "s-2", { when: { flag: "nerve", op: "gt", value: 2 }, closed: "hide", closedNote: "x" }), go("c", "s-2", { once: true, check: { target: 8, fail: { to: "s-3" } } })], {
      timer: { seconds: 8, choiceId: "c" },
      live: { roleId: "ada", goal: "Get the name.", turnsMax: 4, facts: [] },
      lines: [{ id: "l-1", roleId: "ada", text: "Cold.", takes: [] }, { id: "l-2", roleId: "ada", text: "Colder.", takes: [], when: { flag: "nerve", op: "gt", value: 3 } }],
    });
    expect(leverCounts({ screens: [s] })).toEqual({ locked: 1, timed: 1, once: 1, checks: 1, live: 1, conditionalLines: 1 });
  });
});
