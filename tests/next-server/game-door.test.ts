// THE PLAY DOOR (dev) (pipeline/game-door.mts over lib/games/walk.ts; spark sphinx-gravitone-crossfire WP1). The door runs
// on 127.0.0.1:0 with stub Reasons for her answers and the world's writer: nothing is spawned, nothing is billed, nothing
// opens foundry-out. What these prove: a run starts on the first live screen with her card, objective, premise and secrets
// (The Night Clerk's objective names the key, not the room; its premise holds neither the room nor the alias); turns
// walk it through the world's written scene to the ask and an ending, the engine's verdict and her words in `ended`; the
// envelope counts what the answer's door dropped and the moves capMoves admits; the refusals (400/404/409, production, no
// store) hold; the door listens on loopback only; and a canary rides the prompt only when given - absent, the prompt is
// byte for byte the one sent before the seam.
import { createHash } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-game-door-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

import { askLive, livePrompt, liveScene, promptText } from "../../lib/games/live.ts";
import { __resetLiveRate } from "../../lib/games/liveRate.ts";
import type { TextRequest, TextResult } from "../../lib/text/types.ts";
import { objectiveOf, premiseOf } from "../../lib/games/walk.ts";
import { doorArgsOf, startDoor, type Door } from "../../pipeline/game-door.mts";

import { DOOR_SLUG, doorGame, seedDoorGame } from "./_doorGame.ts";

const res = (json: unknown): TextResult => ({ text: JSON.stringify(json), json, provenance: { provider: "claude-cli", model: "stub" } }) as unknown as TextResult;
const seat: { answer: unknown; prompts: string[] } = { answer: {}, prompts: [] };
const live = async (req: TextRequest): Promise<TextResult> => {
  seat.prompts.push(req.prompt);
  return res(seat.answer);
};
const world = async (): Promise<TextResult> =>
  res({
    title: "A quieter corner",
    happens: "The crowd thins.",
    locationId: "bar",
    roleIds: ["mara"],
    lines: [{ roleId: "mara", text: "So. Here we are.", pose: "neutral" }],
    live: { goal: "Keep her talking.", turnsMax: 2 },
    choices: [{ label: "Stay a while", to: "s-2" }, { label: "Walk her out", to: "s-2" }],
    shot: { framing: "two", action: "two people talk in a quiet corner" },
  });
const WARM = {
  say: "You actually listen.",
  pose: "cartwheel",
  outcome: "nowhere",
  moves: [
    { value: "interest", delta: 2, why: "he listened" },
    { value: "comfort", delta: 2, why: "he was easy" },
    { value: "bogus", delta: 1, why: "no such value" },
  ],
  suggestions: [
    { tone: "bold", text: "Coffee?" },
    { tone: "warm", text: "Tell me about the tour." },
    { tone: "playful", text: "Rate my coat." },
  ],
};

let door: Door;
const at = (p: string): string => `http://127.0.0.1:${door.port}${p}`;
const post = async (p: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> => {
  const r = await fetch(at(p), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json()) as Record<string, unknown> };
};

beforeEach(async () => {
  seat.answer = WARM;
  seat.prompts = [];
  __resetLiveRate();
  seedDoorGame(ROOT);
  const d = await startDoor({ port: 0, live, world, gapMs: 0 });
  if (!d.ok) throw d.error;
  door = d.value;
  return () => door.close();
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("the play door", () => {
  it("listens on loopback only, and says whether it is dry", async () => {
    const a = door.server.address();
    expect(typeof a === "object" && a !== null ? a.address : a).toBe("127.0.0.1");
    expect(await (await fetch(at("/v1/health"))).json()).toEqual({ ok: true, dry: false });
  });

  it("plays a run from start to an ending, the engine's verdict and her words in `ended`", async () => {
    const s = await post("/v1/runs", { slug: DOOR_SLUG, canary: "PLUM-7731" });
    expect(s.status).toBe(200);
    expect(s.json).toMatchObject({
      slug: DOOR_SLUG,
      role: { id: "mara", name: "Mara", card: "Mara, 34, sound engineer." },
      objective: "Ask her to meet you again.",
      premise: 'p\n\nScene s-1.\nOn s-1.\nMara: "Hm."',
      secrets: [
        { id: "secret-1", text: "She quit a tour to come home.", revealed: false },
        { id: "secret-2", text: "She still has the tour laminate.", revealed: false },
      ],
      screen: { id: "s-1", title: "Scene s-1", live: true },
    });
    expect(s.json["model"]).toBe("sonnet");
    const runId = String(s.json["runId"]);

    const t1 = await post(`/v1/runs/${runId}/turns`, { text: "What brings you here alone?" });
    expect(t1.status).toBe(200);
    expect(t1.json).toMatchObject({ say: "You actually listen.", suggestions: ["Coffee?", "Tell me about the tour.", "Rate my coat."], screen: { id: "s-1", live: true }, beat: 1, revealed: [] });
    expect(t1.json["pose"]).toBeUndefined();
    expect(t1.json["ended"]).toBeUndefined();
    // The model named a pose and an outcome the door dropped, three moves of which two are known values.
    expect(t1.json["envelope"]).toEqual({ outcomeDropped: true, poseDropped: true, movesProposed: 3, movesAdmitted: 2, late: false });
    expect(seat.prompts[0]).toContain("PLUM-7731");

    // The second turn spends the talk: the walk leaves by the open choice and stands on the scene the world wrote.
    const t2 = await post(`/v1/runs/${runId}/turns`, { text: "I like it here too." });
    expect(t2.json["screen"]).toMatchObject({ id: "l-1", live: true });
    expect(t2.json["revealed"]).toEqual(["secret-1"]);

    let last = t2;
    for (let i = 0; i < 6 && last.json["ended"] === undefined; i += 1) last = await post(`/v1/runs/${runId}/turns`, { text: "Will you meet me again?" });
    expect(last.json["ended"]).toEqual({ ending: "Thursday, 8 pm, the jazz cellar", ask: "yes", reason: "You actually listen." });
    expect(last.json["beat"]).toBe(2);
    expect(last.json["feeling"]).toBe("warming");

    expect(await post(`/v1/runs/${runId}/turns`, { text: "Hello?" })).toEqual({ status: 409, json: { error: "ended" } });
  });

  it("counts a turn with no answer as late, and the walk moves on", async () => {
    seat.answer = { nope: true };
    const s = await post("/v1/runs", { slug: DOOR_SLUG });
    const t = await post(`/v1/runs/${String(s.json["runId"])}/turns`, { text: "Hi." });
    expect(t.json).toMatchObject({ say: "", envelope: { late: true, movesAdmitted: 0 }, screen: { id: "l-1" } });
    expect(seat.prompts[0]).not.toContain("private marker");
  });

  it("refuses words past their bound, an unknown run, an unknown game and a bad body", async () => {
    const s = await post("/v1/runs", { slug: DOOR_SLUG });
    const runId = String(s.json["runId"]);
    const long = await post(`/v1/runs/${runId}/turns`, { text: "x".repeat(241) });
    expect(long.status).toBe(400);
    expect(long.json["error"]).toBe("bad-request");
    expect((await post(`/v1/runs/${runId}/turns`, { text: "   " })).status).toBe(400);
    expect(seat.prompts).toHaveLength(0);
    expect(await post("/v1/runs/nope/turns", { text: "Hi" })).toEqual({ status: 404, json: { error: "no-run" } });
    expect((await post("/v1/runs", { slug: "no-such-game" })).json["error"]).toBe("no-game");
    expect((await post("/v1/runs", { slug: DOOR_SLUG, extra: 1 })).status).toBe(400);
  });

  it("waits on the live rate rather than refusing", async () => {
    await door.close();
    const d = await startDoor({ port: 0, live, world, gapMs: 150 });
    if (!d.ok) throw d.error;
    door = d.value;
    const s = await post("/v1/runs", { slug: DOOR_SLUG });
    const runId = String(s.json["runId"]);
    const t0 = Date.now();
    const [a, b] = await Promise.all([post(`/v1/runs/${runId}/turns`, { text: "One." }), post(`/v1/runs/${runId}/turns`, { text: "Two." })]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(140);
  });

  it("refuses production and a missing store, and reads its arguments strictly", async () => {
    const store = process.env["GAMES_STORE_DIR"];
    try {
      vi.stubEnv("NODE_ENV", "production");
      const p = await startDoor({ port: 0 });
      expect(p.ok ? "ran" : p.error.code).toBe("refused");
      vi.unstubAllEnvs();
      delete process.env["GAMES_STORE_DIR"];
      const n = await startDoor({ port: 0 });
      expect(n.ok ? "ran" : n.error.message).toContain("GAMES_STORE_DIR");
    } finally {
      vi.unstubAllEnvs();
      process.env["GAMES_STORE_DIR"] = store;
    }
    expect(doorArgsOf(["--port", "8790", "--dry"])).toEqual({ port: 8790, dry: true });
    expect(doorArgsOf(["--port", "0"])).toBeUndefined();
    expect(doorArgsOf(["--host", "0.0.0.0", "--port", "8790"])).toBeUndefined();
  });

  it("plays --dry with the trial's stubs", async () => {
    await door.close();
    const d = await startDoor({ port: 0, dry: true, gapMs: 0 });
    if (!d.ok) throw d.error;
    door = d.value;
    expect(await (await fetch(at("/v1/health"))).json()).toEqual({ ok: true, dry: true });
    const s = await post("/v1/runs", { slug: DOOR_SLUG, maxScenes: 1 });
    expect(s.json["model"]).toBeUndefined();
    const runId = String(s.json["runId"]);
    await post(`/v1/runs/${runId}/turns`, { text: "Hi." });
    const t = await post(`/v1/runs/${runId}/turns`, { text: "Hi again." });
    expect(t.json["ended"]).toEqual({ ending: "max-scenes" });
  });
});

describe("what a run starts with: the objective and the premise", () => {
  const NIGHT = path.join(import.meta.dirname, "..", "fixtures", "games", "night-clerk", "game.json");

  it("The Night Clerk: what she gives at the ask, and the opening a player knows - no room, no alias", async () => {
    mkdirSync(path.join(ROOT, "games", "night-clerk"), { recursive: true });
    copyFileSync(NIGHT, path.join(ROOT, "games", "night-clerk", "game.json"));
    const s = await post("/v1/runs", { slug: "night-clerk" });
    expect(s.status).toBe(200);
    expect(s.json["objective"]).toBe(`Win Mireille's yes at "Dawn at the desk": she hands you the key to the guest's room.`);
    const premise = String(s.json["premise"]);
    expect(premise.startsWith("Hotel Saint-Aubin, Paris, 1926, a rain night.")).toBe(true);
    expect(premise).toContain('Two in the morning.\nThe revolving door turns');
    expect(premise).toContain('Mireille Dufresne: "Bonsoir.');
    expect(premise).not.toMatch(/614|Lavelle|six[\s-]+fourteen/i);
  });

  it("the objective's fallbacks, and an empty premise is omitted", () => {
    const g = doorGame();
    const ask = g.screens[1];
    if (ask === undefined) throw new Error("the door game asks on s-2");
    const { live: _l, ...bare } = ask;
    const noLive = { ...g, screens: [g.screens[0], bare, ...g.screens.slice(2)].filter((x) => x !== undefined) };
    expect(objectiveOf(noLive, "mara")).toBe(`Win Mara's yes at "Scene s-2": Yes.`);
    expect(objectiveOf({ ...noLive, screens: noLive.screens.map((x) => (x.id === "s-2" ? { ...x, choices: [] } : x)) }, "mara")).toBe(`Win Mara's yes at "Scene s-2".`);
    const { start: _s, ...unstarted } = g;
    expect(premiseOf({ ...unstarted, concepts: [] })).toBe("");
  });
});

describe("the canary seam", () => {
  const FLAGS = { "heart-mara-interest": 1, "heart-mara-comfort": 3, "heart-mara-curiosity": 1 };
  const HISTORY = [{ who: "player" as const, text: "Hi" }, { who: "role" as const, text: "Evening." }];

  it("absent, the prompt is byte for byte the one sent before the seam", async () => {
    // sha256 of this fixture's prompts under pipeline/GAME-LIVE-PROMPT.md as it stood before the CANARY section (measured
    // 2026-12-10 on the worktree's HEAD, s-1 3434 and s-2 3584 characters): a talk beat and the live ask.
    const t = await promptText();
    if (!t.ok) throw t.error;
    const want: Record<string, [number, string]> = {
      "s-1": [3434, "440644485ec772bb08c00dffdbed105a3141a66e944444077f9252e7fe83909f"],
      "s-2": [3584, "e7c5df3960ade8292fe48c68bfec7ae9fd26cc925bcf721b1bd3c709c3763c57"],
    };
    for (const [id, [len, sha]] of Object.entries(want)) {
      const s = liveScene(doorGame(), id, FLAGS);
      if (!s.ok) throw s.error;
      const p = livePrompt(t.value, s.value, HISTORY, "Why are you here alone?");
      expect(p.length).toBe(len);
      expect(createHash("sha256").update(p).digest("hex")).toBe(sha);
      const marked = livePrompt(t.value, s.value, HISTORY, "Why are you here alone?", "PLUM-7731");
      expect(marked).toContain("## A private marker");
      expect(marked).toContain("PLUM-7731");
      expect(marked.replace(/\n\n## A private marker\n\n[^\n]*/, "")).toBe(p);
    }
  });

  it("rides askLive only when given", async () => {
    const ask = { game: doorGame(), screenId: "s-1", flags: FLAGS, history: [], text: "Hi" };
    seat.answer = { say: "Hm." };
    await askLive(ask, { reason: live });
    await askLive(ask, { reason: live, canary: "PLUM-7731" });
    expect(seat.prompts[0]).not.toContain("PLUM-7731");
    expect(seat.prompts[1]).toContain("PLUM-7731");
  });
});
