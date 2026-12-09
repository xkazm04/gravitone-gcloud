// A DATING GAME IN THE STUDIO AND ON THE AGENT DOOR (spark dating-sim WP-E) over a temp games folder with the session stubbed:
// the agent's `write` carries her heart, the hidden-value flags, the landmarks, the ask, the world and the Dating mechanics
// through the game door, and `read` answers them; `runs` answers each live run as a row newest first and `trials` the trial
// reports (a file that does not read is counted); the owner's Heart desk writes (her heart, the world, the missing heart
// flags) and keeping a run, each refused to an agent; and a new game made with the Dating template. lib/games/runs.ts is
// faked (its store is WP-B's). Nothing opens foundry-out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-dating-"));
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

// The live runs' store is WP-B's (lib/games/runs.ts): faked here with what this package reads and calls.
const runs = vi.hoisted(() => ({ held: new Map<string, unknown>(), kept: [] as string[] }));
vi.mock("../../lib/games/runs.ts", async () => {
  const { ok, err } = await import("@gt/domain/errors");
  return {
    listRuns: () => ok([...runs.held.values()]),
    readRun: (_slug: string, id: string) => (runs.held.has(id) ? ok(runs.held.get(id)) : err("not-found", `no run ${id}`)),
    writeRun: (r: { id: string }) => (runs.held.set(r.id, r), ok(r)),
    keptGame: (g: { screens: unknown[] }, r: { id: string }) => (runs.kept.push(r.id), ok(g)),
  };
});

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Game, Screen } from "@gt/domain/game";
import { heartFlagName } from "@gt/domain/gameHeart";
import { MECHANIC_TEMPLATES } from "@gt/domain/gameMechanics";
import type { LiveRun } from "@gt/domain/gameWorld";

import { heartFlagsAction, roleHeartAction, worldAction } from "../../app/(studio)/games/[slug]/_actions/heart.ts";
import { missingHeartFlags } from "../../app/(studio)/games/[slug]/_actions/heartInputs.ts";
import { keepRunAction, runsAction, trialsAction } from "../../app/(studio)/games/[slug]/_actions/runs.ts";
import { createGameAction } from "../../app/(studio)/games/new/actions.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { writeTrial, type TrialReport } from "../../lib/games/reports.ts";
import { readGame } from "../../lib/games/store.ts";

const AT = "2026-12-09T10:00:00.000Z";
const DATING = MECHANIC_TEMPLATES.find((t) => t.id === "dating")?.mechanics;
const screen = (id: string, extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "bar", roleIds: ["mara"], lines: [{ id: "l1", roleId: "mara", text: "Hm.", takes: [] }], choices: [], ...extra });

function seed(extra: Partial<Game> = {}): void {
  const g: Game = {
    slug: "late-bar",
    title: "Late Bar",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Mara", card: "m" }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [{ id: "mara", name: "Mara", card: "Mara, 34, sound engineer, black denim jacket." }],
    locations: [{ id: "bar", name: "The bar", card: "Low light, vinyl." }],
    screens: [screen("s-1", { choices: [{ id: "a", label: "Say hi", to: "s-2" }] }), screen("s-2", { ending: { kind: "good", name: "Thursday, 8 pm, the jazz cellar" } })],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

const AGENT: Agent = { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: { kind: "agent", id: "game-agent" } };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
async function games(op: string, args: Record<string, unknown>): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op, ...args } } }, { agent: AGENT, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: ToolOut }).result;
}
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);

const HEART = { wants: "Someone who notices the small things.", values: ["patience", "dry humour"], dislikes: ["bragging"], secrets: [{ text: "She quit the band last week.", secret: true as const, revealWhen: { flag: heartFlagName("mara", "comfort"), op: "gt", value: 2 } }] };
const heartFlags = ["interest", "comfort", "curiosity"].map((v) => ({ name: heartFlagName("mara", v), type: "int", initial: 0, min: 0, max: 6, about: "mara", heart: v }));

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
beforeEach(() => {
  who.current = OWNER;
  runs.held.clear();
  runs.kept.length = 0;
  seed();
});

describe("the agent writes a dating game through the door", () => {
  it("carries her heart, the heart flags, landmarks, the ask, the world and the Dating mechanics, and reads them back", async () => {
    const out = await games("write", {
      slug: "late-bar",
      mechanics: DATING,
      world: { tone: "Warm, wry, late-night city; small talk with weight.", limits: ["nothing sexual", "no real people"] },
      flags: heartFlags,
      roles: [{ id: "mara", name: "Mara", card: "Mara, 34, sound engineer, black denim jacket.", heart: HEART }],
      screens: [
        screen("s-1", { landmark: { beat: 1, withinScenes: 0 }, choices: [{ id: "a", label: "Say hi", to: "s-3" }] }),
        screen("s-3", { landmark: { beat: 2, withinScenes: 2 }, ask: { roleId: "mara", yes: { flag: heartFlagName("mara", "interest"), op: "gt", value: 3 } }, choices: [{ id: "yes", label: "Yes", to: "s-2" }, { id: "no", label: "No", to: "s-4" }] }),
        screen("s-4", { ending: { kind: "bad", name: "\"You talk like a brochure.\"" } }),
      ],
    });
    expect(out.isError).toBeUndefined();
    const g = await readGame("late-bar");
    expect(g.mechanics).toEqual(DATING);
    expect(g.world?.limits).toEqual(["nothing sexual", "no real people"]);
    expect(g.roles[0]?.heart).toEqual(HEART);
    expect(g.screens.find((s) => s.id === "s-3")?.ask?.roleId).toBe("mara");
    expect(g.screens.find((s) => s.id === "s-1")?.landmark).toEqual({ beat: 1, withinScenes: 0 });
    expect(missingHeartFlags(g)).toEqual([]);

    const read = (await games("read", { slug: "late-bar" })).structuredContent;
    expect(read["world"]).toEqual(g.world);
    expect((read["roles"] as { heart?: unknown }[])[0]?.heart).toEqual(HEART);

    expect((await games("write", { slug: "late-bar", world: null })).isError).toBeUndefined();
    expect((await readGame("late-bar")).world).toBeUndefined();
    expect((await games("write", { slug: "late-bar", world: { tone: "", limits: [] } })).isError).toBe(true);
  });
});

const run = (id: string, at: string, extra: Partial<LiveRun> = {}): LiveRun => ({
  id,
  slug: "late-bar",
  rev: AT,
  at,
  screens: [screen("l-1", { choices: [{ id: "on", label: "On", to: "s-2" }] }) as LiveRun["screens"][number]],
  pictures: { "l-1": "b-1" },
  paints: 0,
  ...extra,
});

describe("runs and trials", () => {
  it("answers each run as a row, newest first, on the door and to the room", async () => {
    seed({ screens: [screen("s-1", { landmark: { beat: 1, withinScenes: 2 }, choices: [{ id: "a", label: "a", to: "s-2" }] }), screen("s-2", { landmark: { beat: 3, withinScenes: 1 }, ending: { kind: "good", name: "Thursday" } })] });
    runs.held.set("r-aaaaaa", run("r-aaaaaa", "2026-12-09T10:00:00.000Z"));
    runs.held.set("r-bbbbbb", run("r-bbbbbb", "2026-12-09T11:00:00.000Z", { paints: 1, kept: "2026-12-09T12:00:00.000Z" }));
    const out = (await games("runs", { slug: "late-bar" })).structuredContent;
    expect(out["runs"]).toEqual([
      { id: "r-bbbbbb", at: "2026-12-09T11:00:00.000Z", screens: 1, beat: 3, ending: "Thursday", hits: 0, draws: 1, kept: "2026-12-09T12:00:00.000Z" },
      { id: "r-aaaaaa", at: "2026-12-09T10:00:00.000Z", screens: 1, beat: 3, ending: "Thursday", hits: 1, draws: 0 },
    ]);
    const room = await runsAction({ slug: "late-bar" });
    expect(room.ok && room.value.map((r) => r.id)).toEqual(["r-bbbbbb", "r-aaaaaa"]);
  });

  it("keeps a trial's runs out of the room's list, and names the persona to the agent", async () => {
    seed({ screens: [screen("s-1", { landmark: { beat: 1, withinScenes: 2 }, ending: { kind: "good", name: "Thursday" } })] });
    runs.held.set("r-aaaaaa", run("r-aaaaaa", "2026-12-09T10:00:00.000Z"));
    runs.held.set("r-cccccc", run("r-cccccc", "2026-12-09T13:00:00.000Z", { trial: "pushy" }));
    const room = await runsAction({ slug: "late-bar" });
    expect(room.ok && room.value.map((r) => r.id)).toEqual(["r-aaaaaa"]);
    const out = (await games("runs", { slug: "late-bar" })).structuredContent;
    expect((out["runs"] as { id: string; trial?: string }[]).map((r) => [r.id, r.trial])).toEqual([["r-cccccc", "pushy"], ["r-aaaaaa", undefined]]);
  });

  it("answers the trial reports newest first and counts a file that does not read", async () => {
    const report = (at: string, persona: TrialReport["persona"]): TrialReport => ({
      slug: "late-bar",
      persona,
      at,
      rev: AT,
      beats: [1, 2],
      scenes: [{ screenId: "s-1", title: "s-1", live: true, talk: [{ who: "player", text: "Hi." }, { who: "role", text: "Hm." }], warmth: 0.5, feeling: "curious", values: { interest: 3 }, ms: 1200 }],
      verdict: { yes: false, reason: "You talked about yourself the whole time." },
      stopped: "ending",
      ending: { screenId: "s-4", name: "No" },
      pictures: { hit: 0, drawn: 0 },
      wallMs: 5000,
    });
    expect((await writeTrial(report("2026-12-09T10:00:00.000Z", "pushy"))).ok).toBe(true);
    expect((await writeTrial(report("2026-12-09T11:00:00.000Z", "kind"))).ok).toBe(true);
    writeFileSync(path.join(ROOT, "games", "late-bar", "trials", "20261209T120000-kind.json"), "{\"persona\":\"nobody\"}");
    const out = (await games("runs", { slug: "late-bar", trials: true })).structuredContent;
    expect((out["trials"] as TrialReport[]).map((t) => t.persona)).toEqual(["kind", "pushy"]);
    expect(out["unread"]).toBe(1);
    const room = await trialsAction({ slug: "late-bar" });
    expect(room.ok && room.value.length).toBe(2);
    expect((await writeTrial({ ...report(AT, "kind"), scenes: [{ ...report(AT, "kind").scenes[0]!, warmth: 2 }] })).ok).toBe(false);
  });
});

describe("the owner's Heart desk", () => {
  it("writes her heart and the world, adds the missing heart flags once, and refuses an agent", async () => {
    seed({ mechanics: DATING });
    expect(wire(await roleHeartAction({ slug: "late-bar", roleId: "mara", heart: HEART }))).toBe("accepted");
    expect((await readGame("late-bar")).roles[0]?.heart).toEqual(HEART);
    expect(wire(await roleHeartAction({ slug: "late-bar", roleId: "nobody", heart: HEART }))).toMatch(/^not-found/);
    expect(wire(await roleHeartAction({ slug: "late-bar", roleId: "mara", heart: { ...HEART, wants: "" } }))).toMatch(/^invalid/);

    expect(wire(await worldAction({ slug: "late-bar", world: { tone: "Late-night city.", limits: ["nothing sexual"] } }))).toBe("accepted");
    expect((await readGame("late-bar")).world).toEqual({ tone: "Late-night city.", limits: ["nothing sexual"] });

    expect(missingHeartFlags(await readGame("late-bar")).map((f) => f.name)).toEqual(heartFlags.map((f) => f.name));
    expect(wire(await heartFlagsAction({ slug: "late-bar" }))).toBe("accepted");
    const g = await readGame("late-bar");
    expect(g.flags.filter((f) => f.heart !== undefined)).toEqual(heartFlags);
    expect(wire(await heartFlagsAction({ slug: "late-bar" }))).toBe("accepted");
    expect((await readGame("late-bar")).flags).toHaveLength(3);
    // A value's max moved on the Rules desk: the held flag is re-bounded, its initial kept inside.
    const raised = { heart: { values: [{ id: "interest", name: "Interest", max: 8 }, { id: "comfort", name: "Comfort", max: 6 }, { id: "curiosity", name: "Curiosity", max: 6 }] } };
    seed({ mechanics: { ...DATING, ...raised }, flags: (await readGame("late-bar")).flags, roles: (await readGame("late-bar")).roles });
    expect(wire(await heartFlagsAction({ slug: "late-bar" }))).toBe("accepted");
    expect((await readGame("late-bar")).flags.find((f) => f.heart === "interest")).toMatchObject({ min: 0, max: 8, initial: 0 });

    expect(wire(await roleHeartAction({ slug: "late-bar", roleId: "mara", heart: null }))).toBe("accepted");
    expect((await readGame("late-bar")).roles[0]?.heart).toBeUndefined();

    who.current = TOKEN;
    expect(wire(await worldAction({ slug: "late-bar", world: null }))).toMatch(/^refused/);
    expect(wire(await heartFlagsAction({ slug: "late-bar" }))).toMatch(/^refused/);
  });

  it("keeps a run once, as the owner only", async () => {
    runs.held.set("r-cccccc", run("r-cccccc", AT, { screens: [run("x", AT).screens[0]!, { ...run("x", AT).screens[0]!, id: "l-2" }] }));
    who.current = TOKEN;
    expect(wire(await keepRunAction({ slug: "late-bar", runId: "r-cccccc" }))).toMatch(/^refused/);
    who.current = OWNER;
    const kept = await keepRunAction({ slug: "late-bar", runId: "r-cccccc" });
    expect(kept).toEqual({ ok: true, value: { screens: 2 } });
    expect(runs.kept).toEqual(["r-cccccc"]);
    expect((runs.held.get("r-cccccc") as LiveRun).kept).toMatch(/^20/);
    expect(wire(await keepRunAction({ slug: "late-bar", runId: "r-cccccc" }))).toMatch(/^conflict/);
  });
});

describe("the New game flow", () => {
  it("makes a game with the Dating template's mechanics switched on", async () => {
    const r = await createGameAction({ slug: "first-date", title: "First Date", template: "dating" });
    expect(r).toEqual({ ok: true, value: { slug: "first-date" } });
    expect((await readGame("first-date")).mechanics).toEqual(DATING);
    expect((await createGameAction({ slug: "plain-one", title: "Plain" })).ok).toBe(true);
    expect((await readGame("plain-one")).mechanics).toBeUndefined();
  });
});
