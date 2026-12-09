// THE LIVE WORLD'S WRITER AND ITS RUNS (lib/games/world.ts, lib/games/runs.ts; spark dating-sim WP-B). The seat is a stub
// `reason` handed through the deps (nothing spawned, nothing billed); runs are written under a temp GAMES_STORE_DIR, never
// the operator's store.

import { mkdtempSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Game, Screen } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import type { Walk } from "@gt/domain/gamePlay";
import type { LiveRun } from "@gt/domain/gameWorld";

import { keptGame, listRuns, newRunId, readRun, writeRun } from "../../lib/games/runs.ts";
import { nextScene, WORLD_SCHEMA } from "../../lib/games/world.ts";
import { TextError } from "../../lib/text/errors.ts";
import type { TextRequest, TextResult } from "../../lib/text/types.ts";

const AT = "2026-12-09T10:00:00.000Z";
let dir = "";
const savedDir = process.env["GAMES_STORE_DIR"];
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "gt-world-"));
  process.env["GAMES_STORE_DIR"] = dir;
});
afterAll(() => {
  if (savedDir === undefined) delete process.env["GAMES_STORE_DIR"];
  else process.env["GAMES_STORE_DIR"] = savedDir;
  rmSync(dir, { recursive: true, force: true });
});

type Seat = { answers: (unknown | Error)[]; requests: TextRequest[] };
const seat: Seat = { answers: [], requests: [] };
const reason = async (req: TextRequest): Promise<TextResult> => {
  seat.requests.push(req);
  const a = seat.answers.shift();
  if (a instanceof Error) throw a;
  return { text: JSON.stringify(a), json: a, provenance: { provider: "claude-cli", model: "stub" } } as unknown as TextResult;
};
beforeEach(() => {
  seat.answers = [];
  seat.requests = [];
});

const screen = (id: string, over: Partial<Screen> = {}): Screen => ({ id, title: `Beat ${id}`, happens: `What happens at ${id}.`, locationId: "shop", roleIds: ["mara"], lines: [], choices: [], ...over });
const GAME: Game = {
  slug: "bookshop",
  title: "The Bookshop",
  concepts: [],
  start: "s-1",
  flags: [
    { name: "heart-nell-interest", type: "int", initial: 0, min: 0, max: 6, about: "nell", heart: "interest" },
    { name: "heart-nell-comfort", type: "int", initial: 0, min: 0, max: 6, about: "nell", heart: "comfort" },
  ],
  roles: [
    { id: "mara", name: "Mara", card: "Thirty-four, runs the bookshop, dry humour." },
    {
      id: "nell",
      name: "Nell",
      card: "Thirty-one, the bookseller across the street.",
      heart: {
        wants: "A slow evening with someone who listens.",
        values: ["honesty"],
        dislikes: ["bragging"],
        secrets: [
          { text: "She is leaving town in spring.", secret: true, revealWhen: { flag: "heart-nell-comfort", op: "gt", value: 4 } },
          { text: "She kept his first note.", secret: true, revealWhen: { flag: "heart-nell-interest", op: "gt", value: 1 } },
        ],
      },
    },
  ],
  locations: [
    { id: "shop", name: "Bookshop", card: "Warm." },
    { id: "pier", name: "Pier", card: "Wind." },
  ],
  screens: [
    screen("s-1", { landmark: { beat: 1, withinScenes: 0 }, choices: [{ id: "go", label: "Go in", to: "s-2" }] }),
    screen("s-2", { title: "First words", landmark: { beat: 2, withinScenes: 2 }, choices: [{ id: "on", label: "On", to: "s-3" }] }),
    screen("s-3", { title: "The ask", landmark: { beat: 3, withinScenes: 0 }, ending: { kind: "good", name: "Yes" } }),
  ],
  retired: ["s-9"],
  mechanics: { live: { turnsMax: 4 }, heart: { values: [{ id: "interest", name: "Interest", max: 6 }, { id: "comfort", name: "Comfort", max: 6 }] }, world: { paintsPerRun: 6 } },
  world: { tone: "A rainy harbour town, gentle and adult.", limits: ["no real people"] },
  createdAt: AT,
  updatedAt: AT,
};
const FLAGS = { "heart-nell-interest": 2, "heart-nell-comfort": 1 };
const atStart: Walk = [{ screen: "s-1", flags: FLAGS }];
const atBeat2: Walk = [...atStart, { screen: "s-2", flags: FLAGS, via: { choice: "go", label: "Go in" } }];
const scene = (to: [string, string]) => ({
  title: "Rain on the glass",
  happens: "Nell ducks in from the rain, shaking out an umbrella.",
  locationId: "shop",
  roleIds: ["nell"],
  lines: [{ roleId: "nell", text: "Is it always this quiet?", pose: "sly" }, { roleId: "nell", text: "I like it.", pose: "not-a-pose" }],
  live: { roleId: "nell", goal: "Find out why she came in.", turnsMax: 9 },
  choices: [
    { label: "Offer her tea", to: to[0] },
    { label: "Walk her to the door", to: to[1] },
  ],
  shot: { framing: "two", time: "dusk", action: "Nell shaking rain off an umbrella" },
});
const deps = { reason, template: undefined, now: () => new Date(AT) };

describe("the live world's writer", () => {
  it("the director's word: a beat whose scenes ran out comes next with no turn", async () => {
    const r = await nextScene(GAME, undefined, [{ screen: "s-1", flags: FLAGS }, { screen: "s-2", flags: FLAGS }], deps);
    // From beat 2 the next is beat 3, with no scenes before it.
    expect(r.ok && r.value.next).toEqual({ landmark: "s-3" });
    expect(seat.requests).toHaveLength(0);
    expect(r.ok && readRun(GAME.slug, r.value.run.id).ok).toBe(true);
  });

  it("a good answer is written to the run as l-1, then l-2 on the next call", async () => {
    seat.answers = [scene(["l-2", "s-2"])];
    const first = await nextScene(GAME, undefined, atStart, { ...deps, now: () => new Date(AT) });
    if (!first.ok) throw new Error(first.error.message);
    const one = first.value.next;
    expect("id" in one && one.id).toBe("l-1");
    if (!("id" in one)) return;
    expect(one.live).toEqual({ roleId: "nell", goal: "Find out why she came in.", turnsMax: 4, facts: [] });
    expect(one.lines.map((l) => [l.id, l.pose])).toEqual([["line-1", "sly"], ["line-2", undefined]]);
    expect(one.choices.map((c) => [c.id, c.to])).toEqual([["c-1", "l-2"], ["c-2", "s-2"]]);
    expect(one.shot).toEqual({ framing: "two", time: "dusk", action: "Nell shaking rain off an umbrella", locationId: "shop", roleIds: ["nell"] });
    expect(first.value.run.rev).toBe(GAME.updatedAt);
    expect(seat.requests[0]?.turn).toBe("game-world");
    expect(seat.requests[0]?.schema).toBe(WORLD_SCHEMA);

    seat.answers = [scene(["l-3", "s-2"])];
    const walk: Walk = [...atStart, { screen: "l-1", flags: FLAGS, via: { choice: "c-1", label: "Offer her tea" } }];
    const second = await nextScene(GAME, first.value.run, walk, deps);
    if (!second.ok) throw new Error(second.error.message);
    expect("id" in second.value.next && second.value.next.id).toBe("l-2");
    const stored = readRun(GAME.slug, first.value.run.id);
    expect(stored.ok && stored.value.screens.map((s) => s.id)).toEqual(["l-1", "l-2"]);
  });

  it("a run made for a trial carries the persona, and a player's run carries none", async () => {
    seat.answers = [scene(["l-2", "s-2"])];
    const trial = await nextScene(GAME, undefined, atStart, { ...deps, trial: "pushy" });
    if (!trial.ok) throw new Error(trial.error.message);
    expect(trial.value.run.trial).toBe("pushy");
    const stored = readRun(GAME.slug, trial.value.run.id);
    expect(stored.ok && stored.value.trial).toBe("pushy");
    seat.answers = [scene(["l-2", "s-2"])];
    const played = await nextScene(GAME, undefined, atStart, deps);
    expect(played.ok && "trial" in played.value.run).toBe(false);
  });

  it("the prompt carries the world, the beats, her heart with revealed secrets only, and a feeling word, never a number", async () => {
    seat.answers = [scene(["l-2", "s-2"])];
    await nextScene(GAME, undefined, atStart, deps);
    const p = seat.requests[0]?.prompt ?? "";
    expect(p).toContain("A rainy harbour town");
    expect(p).toContain("- no real people");
    expect(p).toContain("beat 2, `s-2` (NEXT): First words.");
    expect(p).toContain("At most 2 more scene(s)");
    expect(p).toContain("`nell` - Nell");
    expect(p).toContain("A slow evening with someone who listens.");
    expect(p).toContain("She kept his first note.");
    expect(p).not.toContain("leaving town in spring");
    expect(p).toContain("right now: guarded.");
    expect(p).toContain('leads to `"l-2"`');
    expect(p).not.toContain("{{");
    expect(p).not.toContain("===REPAIR===");
  });

  it("a bad answer gets exactly one repair, carrying the door's sentence, then falls to the landmark", async () => {
    seat.answers = [{ ...scene(["l-2", "s-2"]), locationId: "moon" }, { ...scene(["s-3", "s-2"]) }];
    const r = await nextScene(GAME, undefined, atStart, deps);
    expect(r.ok && r.value.next).toEqual({ landmark: "s-2" });
    expect(seat.requests).toHaveLength(2);
    expect(seat.requests[0]?.prompt).not.toContain("Your last answer was refused");
    expect(seat.requests[1]?.prompt).toContain("Your last answer was refused");
    expect(seat.requests[1]?.prompt).toContain("`moon` is not a location of this game");
  });

  it("a bad answer mended by the repair is the scene", async () => {
    seat.answers = [new TextError("claude-cli was asked for JSON and answered with prose.", "bad-response", "claude-cli"), scene(["l-2", "s-2"])];
    const r = await nextScene(GAME, undefined, atStart, deps);
    expect(r.ok && "id" in r.value.next && r.value.next.id).toBe("l-1");
    expect(seat.requests).toHaveLength(2);
  });

  it("a seat that cannot answer is no scene and no repair: the landmark comes", async () => {
    seat.answers = [new TextError("The local Claude CLI is not logged in.", "not-logged-in", "claude-cli")];
    const r = await nextScene(GAME, undefined, atStart, deps);
    expect(r.ok && r.value.next).toEqual({ landmark: "s-2" });
    expect(seat.requests).toHaveLength(1);
  });

  it("refuses with the world off, and past the last beat", async () => {
    const { world: _w, ...mechanics } = GAME.mechanics ?? {};
    expect((await nextScene({ ...GAME, mechanics }, undefined, atStart, deps)).ok).toBe(false);
    const done: Walk = [...atBeat2, { screen: "s-3", flags: FLAGS }];
    expect((await nextScene(GAME, undefined, done, deps)).ok).toBe(false);
    expect(seat.requests).toHaveLength(0);
  });
});

describe("live runs", () => {
  const run = (over: Partial<LiveRun> = {}): LiveRun => ({ id: newRunId(), slug: GAME.slug, rev: AT, at: AT, screens: [], pictures: {}, paints: 0, ...over });

  it("a run id fits its pattern; a run round-trips; the list is newest first and skips a broken file", () => {
    const slug = "listing";
    const older = run({ slug, id: "r-aaaaaa01", at: "2026-12-09T09:00:00.000Z" });
    const newer = run({ slug, id: "r-aaaaaa02", at: "2026-12-09T11:00:00.000Z" });
    expect(newRunId()).toMatch(/^r-[0-9a-z]{6,24}$/);
    expect(writeRun(older).ok && writeRun(newer).ok).toBe(true);
    mkdirSync(path.join(dir, slug, "runs"), { recursive: true });
    writeFileSync(path.join(dir, slug, "runs", "r-broken01.json"), "{");
    const list = listRuns(slug);
    expect(list.ok && list.value.map((r) => r.id)).toEqual(["r-aaaaaa02", "r-aaaaaa01"]);
    expect(readdirSync(path.join(dir, slug, "runs")).some((f) => f.endsWith(".tmp"))).toBe(false);
    expect(listRuns("nobody-here").ok).toBe(true);
    expect(writeRun({ ...older, screens: [{ ...screen("s-4"), choices: [] }] }).ok).toBe(false);
  });

  it("keeping a run gives fresh s- ids above every held and retired one, rewires the ways, drops the shot, and passes the game's door", async () => {
    seat.answers = [scene(["l-2", "s-2"]), scene(["l-3", "s-2"])];
    const a = await nextScene(GAME, undefined, atStart, deps);
    if (!a.ok) throw new Error(a.error.message);
    const b = await nextScene(GAME, a.value.run, [...atStart, { screen: "l-1", flags: FLAGS, via: { choice: "c-1", label: "Offer her tea" } }], deps);
    if (!b.ok) throw new Error(b.error.message);
    const kept = keptGame(GAME, b.value.run);
    if (!kept.ok) throw new Error(kept.error.message);
    const added = kept.value.screens.slice(GAME.screens.length);
    expect(added.map((s) => s.id)).toEqual(["s-10", "s-11"]);
    expect(added[0]?.choices.map((c) => c.to)).toEqual(["s-11", "s-2"]);
    // l-2's road on (to l-3) was never written: that way is dropped, the beat's way stays.
    expect(added[1]?.choices.map((c) => c.to)).toEqual(["s-2"]);
    expect(added.some((s) => "shot" in s)).toBe(false);
    expect(parseGame(kept.value).ok).toBe(true);
    expect(keptGame({ ...GAME, slug: "other" }, b.value.run).ok).toBe(false);
  });
});
