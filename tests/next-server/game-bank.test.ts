// THE PICTURE BANK AND LATE PAINT (spark dating-sim WP-C) - lib/games/bank.ts over a temp GAMES_STORE_DIR, and
// lib/games/paint.ts with every dependency faked: the seat's match turn is a stub `reason`, the Codex draw a deferred fake,
// the runs and the blobs in memory. Nothing is spawned, nothing is billed, the kernel store is never opened.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-game-bank-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { ShotCard } from "@gt/domain/gameBank";
import type { LiveRun } from "@gt/domain/gameWorld";

import { bankPrompt, filePrepared, localBank, matchOf, shotOfScreen } from "../../lib/games/bank.ts";
import type { ReasonFn } from "../../lib/games/live.ts";
import { paintFor, paintRunning, type PaintDeps } from "../../lib/games/paint.ts";
import { DRAW_SECONDS } from "../../lib/producers/gameArt.ts";
import type { TextRequest, TextResult } from "../../lib/text/types.ts";

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const AT = "2026-12-09T10:00:00.000Z";
const SHA = (c: string): string => c.repeat(64);
const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
const LENA = "Lena Hart, 31, dark curls, a mustard cardigan";
const SHOT: ShotCard = { locationId: "cafe", roleIds: ["lena"], framing: "close", action: "Lena laughs over coffee at the window table" };

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

let slugN = 0;
const freshSlug = (): string => `bank-${++slugN}`;
function gameDirOf(slug: string): string {
  const d = path.join(ROOT, "games", slug);
  mkdirSync(d, { recursive: true });
  return d;
}

/** A seat that answers `match` and records each prompt. */
function seat(match: unknown, o: { readonly delayMs?: number; readonly fail?: boolean } = {}): { readonly reason: ReasonFn; readonly prompts: string[] } {
  const prompts: string[] = [];
  const reason: ReasonFn = async (req: TextRequest) => {
    prompts.push(req.prompt);
    if (o.delayMs !== undefined) await new Promise((r) => setTimeout(r, o.delayMs));
    if (o.fail === true) throw new Error("The local Claude CLI is not logged in.");
    return { text: JSON.stringify(match), json: match } as unknown as TextResult;
  };
  return { reason, prompts };
}

const TEMPLATE = "NEW {{SHOT}}\nFILED {{CANDIDATES}}";

function fileOne(slug: string, shot: Partial<ShotCard> = {}, c = "a"): string {
  return must(localBank.file(slug, { blobSha: SHA(c), shot: { ...SHOT, ...shot }, prompt: `drawn ${c}`, at: AT, from: "live" })).id;
}

describe("the bank's file and read", () => {
  it("a missing bank is empty; file assigns b-<n+1> and counts a live draw", () => {
    const slug = freshSlug();
    gameDirOf(slug);
    expect(must(localBank.read(slug))).toEqual({ slug, entries: [], stats: { hits: 0, draws: 0, misses: 0, savedSeconds: 0 } });
    expect(fileOne(slug, {}, "a")).toBe("b-1");
    expect(fileOne(slug, {}, "b")).toBe("b-2");
    must(localBank.file(slug, { blobSha: SHA("c"), shot: SHOT, prompt: "p", at: AT, from: "prepared" }));
    const b = must(localBank.read(slug));
    expect(b.entries.map((e) => [e.id, e.uses, e.from])).toEqual([["b-1", 0, "live"], ["b-2", 0, "live"], ["b-3", 0, "prepared"]]);
    expect(b.stats.draws).toBe(2);
  });

  it("a bank.json that fails the door is refused verbatim and never written over", () => {
    const slug = freshSlug();
    writeFileSync(path.join(gameDirOf(slug), "bank.json"), JSON.stringify({ slug, entries: "no", stats: {} }));
    const r = localBank.read(slug);
    expect(r.ok).toBe(false);
    expect(localBank.file(slug, { blobSha: SHA("a"), shot: SHOT, prompt: "p", at: AT, from: "live" }).ok).toBe(false);
    expect(JSON.parse(readFileSync(path.join(gameDirOf(slug), "bank.json"), "utf8")).entries).toBe("no");
  });
});

describe("lookup", () => {
  it("nothing with the hard key: a miss, no seat turn", async () => {
    const slug = freshSlug();
    gameDirOf(slug);
    fileOne(slug, { locationId: "park" });
    const s = seat({ match: "b-1" });
    expect(must(await localBank.lookup(slug, SHOT, { reason: s.reason, template: TEMPLATE }))).toBeNull();
    expect(s.prompts).toHaveLength(0);
    expect(must(localBank.read(slug)).stats).toMatchObject({ misses: 1, hits: 0 });
  });

  it("a hit: the named candidate, uses+1, hits+1, the draw time saved", async () => {
    const slug = freshSlug();
    gameDirOf(slug);
    fileOne(slug, { action: "Lena laughs at the window" }, "a");
    const s = seat({ match: "b-1" });
    const got = must(await localBank.lookup(slug, SHOT, { reason: s.reason, template: TEMPLATE }));
    expect(got?.id).toBe("b-1");
    expect(got?.uses).toBe(1);
    expect(s.prompts[0]).toContain("### b-1");
    expect(s.prompts[0]).toContain(JSON.stringify(SHOT));
    expect(s.prompts[0]).toContain('"drawn a"');
    const b = must(localBank.read(slug));
    expect(b.entries[0]?.uses).toBe(1);
    expect(b.stats).toEqual({ hits: 1, draws: 1, misses: 0, savedSeconds: DRAW_SECONDS });
  });

  it("the seat says null: a miss", async () => {
    const slug = freshSlug();
    gameDirOf(slug);
    fileOne(slug);
    expect(must(await localBank.lookup(slug, SHOT, { reason: seat({ match: null }).reason, template: TEMPLATE }))).toBeNull();
    expect(must(localBank.read(slug)).stats).toMatchObject({ misses: 1, hits: 0 });
  });

  it("the seat names an entry it was not shown: a miss", async () => {
    const slug = freshSlug();
    gameDirOf(slug);
    fileOne(slug);
    fileOne(slug, { locationId: "park" }, "b");
    expect(must(await localBank.lookup(slug, SHOT, { reason: seat({ match: "b-2" }).reason, template: TEMPLATE }))).toBeNull();
    const b = must(localBank.read(slug));
    expect(b.stats).toMatchObject({ misses: 1, hits: 0 });
    expect(b.entries.every((e) => e.uses === 0)).toBe(true);
  });

  it("a late seat and a failed one: a miss each", async () => {
    const slug = freshSlug();
    gameDirOf(slug);
    fileOne(slug);
    expect(must(await localBank.lookup(slug, SHOT, { reason: seat({ match: "b-1" }, { delayMs: 200 }).reason, template: TEMPLATE, timeoutMs: 20 }))).toBeNull();
    expect(must(await localBank.lookup(slug, SHOT, { reason: seat({ match: "b-1" }, { fail: true }).reason, template: TEMPLATE }))).toBeNull();
    expect(must(localBank.read(slug)).stats).toMatchObject({ misses: 2, hits: 0 });
  });

  it("the door: only a candidate's id is a match; the prompt file is read per call", async () => {
    expect(matchOf({ match: "b-1" }, ["b-1"])).toBe("b-1");
    expect(matchOf({ match: "b-9" }, ["b-1"])).toBeNull();
    expect(matchOf({ match: 3 }, ["b-1"])).toBeNull();
    expect(matchOf("b-1", ["b-1"])).toBeNull();
    expect(bankPrompt("{{SHOT}} {{CANDIDATES}} {{OTHER}}", SHOT, [])).toContain("{{OTHER}}");
    const md = readFileSync(path.join(process.cwd(), "pipeline", "GAME-BANK-PROMPT.md"), "utf8");
    expect(md).toContain("{{SHOT}}");
    expect(md).toContain("{{CANDIDATES}}");
  });
});

function game(slug: string, over: Partial<Game> = {}): Game {
  return {
    slug,
    title: "Second Cup",
    concepts: [{ id: "c-1", title: "Second Cup", premise: "A café, a stranger.", look: "soft watercolour, warm light", roles: [{ name: "Lena", card: LENA }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [{ id: "lena", name: "Lena", card: LENA, sheetSha: SHA("5") }],
    locations: [{ id: "cafe", name: "The café", card: "A narrow corner café with steamed windows", plateSha: SHA("6"), weather: "rain" }],
    screens: [
      {
        id: "s-1",
        title: "First sight",
        happens: "Lena looks up from her book.",
        locationId: "cafe",
        roleIds: ["lena"],
        lines: [{ id: "l-1", roleId: "lena", text: "Is this seat taken?", takes: [], pose: "glad" }],
        choices: [],
        image: { variants: [{ id: "v1", blobSha: SHA("7"), prompt: "drawn v1", refs: [], at: AT }, { id: "v2", blobSha: SHA("8"), prompt: "drawn v2", refs: [], at: AT }], picked: "v2" },
      },
      { id: "s-2", title: "Unpicked", happens: "Nothing picked.", locationId: "cafe", roleIds: [], lines: [], choices: [], image: { variants: [{ id: "v1", blobSha: SHA("9"), prompt: "x", refs: [], at: AT }] } },
    ],
    mechanics: { world: { paintsPerRun: 2 } },
    createdAt: AT,
    updatedAt: AT,
    ...over,
  };
}

describe("filePrepared", () => {
  it("files picked screen pictures and plates with derived shot cards, once", () => {
    const slug = freshSlug();
    gameDirOf(slug);
    const g = game(slug);
    expect(must(filePrepared(slug, { game: g }))).toEqual({ filed: 2, held: 0, skipped: [] });
    const b = must(localBank.read(slug));
    const plate = b.entries.find((e) => e.blobSha === SHA("6"));
    const screen = b.entries.find((e) => e.blobSha === SHA("8"));
    expect(plate?.shot).toEqual({ locationId: "cafe", roleIds: [], framing: "wide", weather: "rain", action: "The café. A narrow corner café with steamed windows" });
    expect(plate?.prompt).toContain("soft watercolour");
    expect(screen?.shot).toEqual({ locationId: "cafe", roleIds: ["lena"], framing: "close", pose: "glad", weather: "rain", action: "First sight. Lena looks up from her book." });
    expect(screen?.prompt).toBe("drawn v2");
    expect(b.entries.every((e) => e.from === "prepared")).toBe(true);
    expect(b.stats.draws).toBe(0);
    expect(must(filePrepared(slug, { game: g }))).toEqual({ filed: 0, held: 2, skipped: [] });
    expect(must(localBank.read(slug)).entries).toHaveLength(2);
  });

  it("two roles frame as two; the action is trimmed to 120", () => {
    const g = game("x", { roles: [{ id: "lena", name: "Lena", card: LENA }, { id: "you", name: "You", card: "The player" }] });
    const s = { ...g.screens[0]!, roleIds: ["you", "lena"], happens: "w ".repeat(200) };
    const shot = must(shotOfScreen(g, s));
    expect(shot.framing).toBe("two");
    expect(shot.roleIds).toEqual(["lena", "you"]);
    expect(shot.action.length).toBeLessThanOrEqual(120);
  });
});

/* ── Late paint ───────────────────────────────────────────────────────────── */

type Rig = { readonly deps: PaintDeps; readonly runs: Map<string, LiveRun>; readonly draws: { prompt: string; refs: number }[]; readonly finish: () => void; readonly prompts: string[] };

function rig(slug: string, g: Game, o: { readonly match?: unknown; readonly paints?: number } = {}): Rig {
  const runs = new Map<string, LiveRun>();
  const run: LiveRun = {
    id: "r-abcdef1",
    slug,
    rev: AT,
    at: AT,
    paints: o.paints ?? 0,
    pictures: {},
    screens: [
      { id: "l-1", title: "Coffee", happens: "Lena laughs over coffee.", locationId: "cafe", roleIds: ["lena"], lines: [], choices: [], shot: SHOT },
      { id: "l-2", title: "Rain", happens: "They watch the rain.", locationId: "cafe", roleIds: ["lena"], lines: [], choices: [], shot: { ...SHOT, action: "They watch the rain together" } },
    ],
  };
  runs.set(run.id, run);
  const blobs = new Map<string, Uint8Array>([[SHA("5"), new Uint8Array([5])], [SHA("6"), new Uint8Array([6])]]);
  const draws: { prompt: string; refs: number }[] = [];
  const waiting: (() => void)[] = [];
  const s = seat(o.match ?? { match: null });
  let png = 0;
  const deps: PaintDeps = {
    readGame: () => ok(g),
    readRun: (_slug, id) => {
      const r = runs.get(id);
      return r === undefined ? { ok: false, error: new Error("no run") as never } : ok(r);
    },
    writeRun: (r) => (runs.set(r.id, r), ok(r)),
    reason: s.reason,
    draw: async (prompt, d) => {
      draws.push({ prompt, refs: d.refs.length });
      await new Promise<void>((resolve) => waiting.push(resolve));
      png += 1;
      return { png: new Uint8Array([137, 80, 78, 71, png]) };
    },
    blobs: () =>
      ok({
        put: async (b: Uint8Array) => (blobs.set(sha(b), b), ok({ sha256: sha(b), bytes: b.length, mime: "image/png" })),
        read: async (ref: { sha256: string }) => {
          const b = blobs.get(ref.sha256);
          return b === undefined ? ({ ok: false, error: new Error("no blob") } as never) : ok(b);
        },
      }),
    seatFree: () => true,
    clock: () => new Date(AT),
  };
  return { deps, runs, draws, prompts: s.prompts, finish: () => waiting.splice(0).forEach((f) => f()) };
}

describe("paintFor", () => {
  let slug: string;
  beforeEach(() => {
    slug = freshSlug();
    gameDirOf(slug);
  });

  it("a picture already on the run is answered at once, no seat turn", async () => {
    const id = fileOne(slug, {}, "c");
    const r = rig(slug, game(slug));
    r.runs.set("r-abcdef1", { ...r.runs.get("r-abcdef1")!, pictures: { "l-1": id } });
    expect(must(await paintFor(slug, "r-abcdef1", "l-1", r.deps))).toEqual({ blobSha: SHA("c") });
    expect(r.prompts).toHaveLength(0);
    expect(r.draws).toHaveLength(0);
  });

  it("a bank hit is named on the run and answered, no draw", async () => {
    fileOne(slug, { action: "Lena laughs at the window" }, "d");
    const r = rig(slug, game(slug), { match: { match: "b-1" } });
    expect(must(await paintFor(slug, "r-abcdef1", "l-1", r.deps))).toEqual({ blobSha: SHA("d") });
    expect(r.runs.get("r-abcdef1")?.pictures).toEqual({ "l-1": "b-1" });
    expect(r.runs.get("r-abcdef1")?.paints).toBe(0);
    expect(r.draws).toHaveLength(0);
  });

  it("a miss starts ONE draw: pending, a second ask during it pending without another; landed it is filed, named, counted", async () => {
    const r = rig(slug, game(slug));
    expect(must(await paintFor(slug, "r-abcdef1", "l-1", r.deps))).toEqual({ pending: true });
    expect(must(await paintFor(slug, "r-abcdef1", "l-1", r.deps))).toEqual({ pending: true });
    expect(r.draws).toHaveLength(1);
    expect(r.prompts).toHaveLength(0); // an empty bank asks no seat
    expect(r.draws[0]?.refs).toBe(2); // the plate and Lena's sheet
    expect(r.draws[0]?.prompt).toContain(LENA);
    expect(r.draws[0]?.prompt).toContain("A close shot");
    r.finish();
    await paintRunning(slug, "r-abcdef1", "l-1");
    const run = r.runs.get("r-abcdef1")!;
    expect(run.paints).toBe(1);
    const b = must(localBank.read(slug));
    expect(b.entries).toHaveLength(1);
    expect(b.entries[0]).toMatchObject({ id: "b-1", from: "live", shot: SHOT, uses: 0 });
    expect(run.pictures).toEqual({ "l-1": "b-1" });
    expect(b.stats).toMatchObject({ draws: 1, misses: 1 });
    expect(must(await paintFor(slug, "r-abcdef1", "l-1", r.deps))).toEqual({ blobSha: b.entries[0]?.blobSha });
    expect(r.draws).toHaveLength(1);
  });

  it("at the run's cap: null, no draw (a running draw counts toward it)", async () => {
    const r = rig(slug, game(slug), { paints: 1 });
    expect(must(await paintFor(slug, "r-abcdef1", "l-1", r.deps))).toEqual({ pending: true });
    expect(must(await paintFor(slug, "r-abcdef1", "l-2", r.deps))).toBeNull();
    expect(r.draws).toHaveLength(1);
    r.finish();
    await paintRunning(slug, "r-abcdef1", "l-1");
    const full = rig(slug, game(slug), { paints: 2 });
    expect(must(await paintFor(slug, "r-abcdef1", "l-2", full.deps))).toBeNull();
    expect(full.draws).toHaveLength(0);
  });

  it("no seat slot to spare, or no sheet to draw against: null, no draw", async () => {
    const busy = rig(slug, game(slug));
    expect(must(await paintFor(slug, "r-abcdef1", "l-1", { ...busy.deps, seatFree: () => false }))).toBeNull();
    const g = game(slug);
    const bare = rig(slug, { ...g, roles: [{ id: "lena", name: "Lena", card: LENA }] });
    expect(must(await paintFor(slug, "r-abcdef1", "l-1", bare.deps))).toBeNull();
    expect(busy.draws.length + bare.draws.length).toBe(0);
  });

  it("a game with the live world off is refused", async () => {
    const r = rig(slug, game(slug, { mechanics: {} }));
    const out = await paintFor(slug, "r-abcdef1", "l-1", r.deps);
    expect(out.ok).toBe(false);
  });
});
