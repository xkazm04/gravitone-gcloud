// A DATING GAME'S TRIAL RUN, DRY (spark dating-sim WP-E; pipeline/game-trial.mts): a persona plays one run of a temp game
// with every turn stubbed - the persona's lines, her live answers (lib/games/live.ts askLive over the real prompt file), the
// world's writer (lib/games/world.ts, which writes the run) - and the report lands in `<GAMES_STORE_DIR>/<slug>/trials/` through its door: the scenes with her words,
// the ask's verdict taken by the engine over the flags (never the model), the ending, no pictures. It refuses to run without
// GAMES_STORE_DIR and parses its arguments strictly. No seat, no vendor; nothing opens foundry-out.
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-trial-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game, Screen } from "@gt/domain/game";
import { heartFlagName } from "@gt/domain/gameHeart";
import { MECHANIC_TEMPLATES } from "@gt/domain/gameMechanics";

import { argsOf, PERSONA_WAYS, runTrial, trialPrompt } from "../../pipeline/game-trial.mts";
import { listTrials } from "../../lib/games/reports.ts";

const AT = "2026-12-09T10:00:00.000Z";
const DATING = MECHANIC_TEMPLATES.find((t) => t.id === "dating")?.mechanics;
const screen = (id: string, extra: Partial<Screen> = {}): Screen => ({ id, title: `Scene ${id}`, happens: `On ${id}.`, locationId: "bar", roleIds: ["mara"], lines: [{ id: "l1", roleId: "mara", text: "Hm.", takes: [] }], choices: [], ...extra });

function seed(): void {
  const g: Game = {
    slug: "late-bar",
    title: "Late Bar",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Mara", card: "m" }], picked: true }],
    start: "s-1",
    ...(DATING === undefined ? {} : { mechanics: DATING }),
    world: { tone: "Late-night city.", limits: ["nothing sexual"] },
    flags: ["interest", "comfort", "curiosity"].map((v) => ({ name: heartFlagName("mara", v), type: "int" as const, initial: 1, min: 0, max: 6, about: "mara", heart: v })),
    roles: [{ id: "mara", name: "Mara", card: "Mara, 34, sound engineer.", heart: { wants: "Someone who listens.", values: ["patience"], dislikes: ["bragging"], secrets: [] } }],
    locations: [{ id: "bar", name: "The bar", card: "Low light." }],
    screens: [
      screen("s-1", { landmark: { beat: 1, withinScenes: 0 }, live: { roleId: "mara", goal: "Find out why she is here alone.", turnsMax: 2, facts: [] }, choices: [{ id: "on", label: "Ask her out", to: "s-2" }] }),
      screen("s-2", { landmark: { beat: 2, withinScenes: 2 }, ask: { roleId: "mara", yes: { flag: heartFlagName("mara", "interest"), op: "gt", value: 4 } }, choices: [{ id: "yes", label: "Yes", to: "s-3" }, { id: "no", label: "No", to: "s-4" }] }),
      screen("s-3", { ending: { kind: "good", name: "Thursday, 8 pm, the jazz cellar" } }),
      screen("s-4", { ending: { kind: "bad", name: "\"Not tonight.\"" } }),
    ],
    createdAt: AT,
    updatedAt: AT,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("game-trial --dry", () => {
  it("plays one run and writes its report through the door", async () => {
    seed();
    const r = await runTrial("late-bar", { persona: "pushy", dry: true });
    if (!r.ok) throw r.error;
    expect(existsSync(r.value.file)).toBe(true);
    expect(path.dirname(r.value.file)).toBe(path.join(ROOT, "games", "late-bar", "trials"));
    const t = r.value.report;
    expect(t).toMatchObject({ slug: "late-bar", persona: "pushy", dry: true, rev: AT, stopped: "ending", beats: [1, 2], pictures: { hit: 0, drawn: 0 } });
    // The live world as the player plays it: the first beat's way on lands on the scene written ahead (l-1), whose way on
    // reaches the ask beat; the run is kept beside the game.
    expect(t.scenes.map((s) => s.screenId)).toEqual(["s-1", "l-1", "s-2", "s-4"]);
    expect(t.scenes[1]?.live).toBe(true);
    expect(t.scenes[1]?.talk).toHaveLength(4);
    expect(readdirSync(path.join(ROOT, "games", "late-bar", "runs")).length).toBeGreaterThan(0);
    // Two turns on the live screen, each the persona's line and her answer.
    expect(t.scenes[0]?.talk?.map((x) => x.who)).toEqual(["player", "role", "player", "role"]);
    expect(t.scenes[0]?.talk?.[0]?.text).toBe("Come on, just say yes.");
    expect(Object.keys(t.scenes[0]?.values ?? {})).toEqual(["interest", "comfort", "curiosity"]);
    // The engine's verdict over the flags: interest never passes 4 for a pushy player.
    expect(t.verdict?.yes).toBe(false);
    expect(t.ending).toEqual({ screenId: "s-4", name: "\"Not tonight.\"" });
    const listed = await listTrials("late-bar");
    expect(listed.ok && listed.value.trials.map((x) => x.persona)).toEqual(["pushy"]);
  });

  it("stops at --max-scenes", async () => {
    seed();
    const r = await runTrial("late-bar", { persona: "kind", dry: true, maxScenes: 1 }, { now: () => Date.parse("2026-12-09T13:00:00.000Z") });
    if (!r.ok) throw r.error;
    expect(r.value.report.stopped).toBe("max-scenes");
    expect(r.value.report.scenes).toHaveLength(1);
    expect(readdirSync(path.join(ROOT, "games", "late-bar", "trials"))).toContain("20261209T130000-kind.json");
  });

  it("refuses to run without GAMES_STORE_DIR, and reads its arguments strictly", async () => {
    const held = process.env["GAMES_STORE_DIR"];
    delete process.env["GAMES_STORE_DIR"];
    try {
      const r = await runTrial("late-bar", { persona: "kind", dry: true });
      expect(r.ok ? "ran" : r.error.code).toBe("refused");
    } finally {
      process.env["GAMES_STORE_DIR"] = held;
    }
    expect(argsOf(["late-bar", "--persona", "clumsy", "--max-scenes", "5", "--dry"])).toEqual({ slug: "late-bar", persona: "clumsy", dry: true, maxScenes: 5 });
    expect(argsOf(["late-bar", "--persona", "rude"])).toBeUndefined();
    expect(argsOf(["late-bar"])).toBeUndefined();
    expect(argsOf(["late-bar", "--persona", "kind", "--max-scenes", "0"])).toBeUndefined();
  });

  it("tells the player to ask her out on the ask beat, and nowhere else", () => {
    const t = "{{SCENE}}{{ASK}}";
    const at = trialPrompt(t, "kind", "Mara", { title: "Dawn", happens: "H", ask: { roleId: "mara", yes: { flag: "heart-mara-interest", op: "gt", value: 3 } } }, undefined, [], []);
    expect(at).toContain("asks Mara to meet again");
    expect(trialPrompt(t, "kind", "Mara", { title: "Dawn", happens: "H" }, undefined, [], [])).toBe("Dawn. H");
    expect(PERSONA_WAYS.kind).toContain("shares something real of his own");
  });

  it("fills the persona's prompt in one pass", () => {
    const p = trialPrompt("{{PERSONA}} | {{ROLE_NAME}} | {{HER_LAST}} | {{SUGGESTIONS}} | {{HISTORY}}", "kind", "Mara", { title: "T", happens: "H" }, "{{PERSONA}}", [{ tone: "warm", text: "Hi" }], []);
    expect(p).toBe('kind | Mara | "{{PERSONA}}" | - warm: "Hi" | (nothing yet)');
  });
});
