// A ROLE'S PORTRAITS (spark game-engine WP-D) - lib/games/jobs.ts askArt/confirmAsk and the game-art producer over a temp
// kernel and a temp GAMES_STORE_DIR, through the real store. Dry: the default poses land as stand-ins marked `dry`, the
// sheet first. Live, with FAKE engines (no seat, no Claude): the sheet is the one reference, the card is in every prompt,
// a drifting identity buys exactly one redraw, and a redraw asked for by name replaces that pose alone.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-game-portraits-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game, Portrait } from "@gt/domain/game";
import { POSES } from "@gt/domain/gameStaging";
import { LANE_CAPACITY } from "@gt/domain/lane";
import { closeProcessKernel, processKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";
import { artPlan, parseArtRequest } from "@gt/producers/game-art/define";

import { GAMES_WRITE_OPS } from "../../app/_server/mcp/tools/gamesWrite.ts";
import { artWork, portraitChunks, portraitPrompt, type PortraitRef } from "../../lib/games/draw.ts";
import { askArt, confirmAsk, type ArtScope } from "../../lib/games/jobs.ts";
import { readGame } from "../../lib/games/store.ts";
import { artRequestOf, driveArt, type ArtEngines } from "../../lib/producers/gameArt.ts";
import { standIdea } from "../../lib/producers/scoutIdeaActs.ts";

const AT = "2026-12-08T10:00:00.000Z";
const SHA = (c: string): string => c.repeat(64);
const MARA = "Mara Venn, 34, auburn bob, freckles, a green wool coat over a grey jumper";
const TOM = "Tom Ash, 51, shaved head, a thick grey beard, a canvas work jacket";
const LOOK = "hand-painted gouache, muted teal and rust palette";
const WOODCUT = "Black-and-white woodcut, heavy carved line";
const FOUR = ["neutral", "glad", "angry", "afraid"];

function game(slug: string, over: Partial<Game> = {}): Game {
  return {
    slug,
    title: "The Ferry House",
    concepts: [{ id: "c-1", title: "The Ferry House", premise: "A storm strands strangers.", look: LOOK, roles: [{ name: "Mara", card: MARA }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [
      { id: "mara", name: "Mara", card: MARA },
      { id: "tom", name: "Tom", card: TOM },
    ],
    locations: [{ id: "dock", name: "The dock", card: "A wooden ferry dock" }],
    // Tom is on screen and never speaks: an ask that names no role leaves him out.
    screens: [{ id: "s-1", title: "Dock", happens: "Rain.", locationId: "dock", roleIds: ["mara", "tom"], lines: [{ id: "l-1", roleId: "mara", text: "Then we wait.", takes: [] }], choices: [] }],
    createdAt: AT,
    updatedAt: AT,
    ...over,
  };
}

function seed(g: Game): void {
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

let store: Store;
const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const said = (r: { ok: true } | { ok: false; error: Error }): string => (r.ok ? "ok" : r.error.message);

type Draw = { readonly prompt: string; readonly aspect: string; readonly refs: number };
/** A fake seat and a fake eye: every draw a new picture, the eye answering `reads` in turn, then "holds". */
let shot = 100;
function fakes(reads: string[] = []): { readonly engines: ArtEngines; readonly draws: Draw[]; readonly eyes: string[] } {
  const draws: Draw[] = [];
  const eyes: string[] = [];
  return {
    draws,
    eyes,
    engines: {
      draw: async (prompt, o) => {
        draws.push({ prompt, aspect: o.aspect, refs: o.refs.length });
        shot += 1;
        return { png: new Uint8Array(standIdea(shot)) };
      },
      eye: async (prompt) => {
        eyes.push(prompt);
        return { ok: true, reply: `{"identity":"${reads.shift() ?? "holds"}","room":"holds","wardrobe":"holds","reason":"read"}` };
      },
    },
  };
}

async function run(slug: string, scope: ArtScope, mode: "dry" | "live", engines: ArtEngines = {}): Promise<readonly string[]> {
  const ask = must(askArt(slug, scope, { store }));
  const c = must(confirmAsk(ask.receiptId, mode, { store, dryOnly: mode === "dry" }));
  if (c.kind !== "launched") throw new Error("stale");
  for (const id of c.jobIds) {
    const report = must(await driveArt(store, id, { dryOnly: mode === "dry", engines }));
    expect(report.outcome, report.reason ?? report.job?.error?.message).toBe("done");
  }
  return c.jobIds;
}
const held = async (slug: string, roleId = "mara"): Promise<readonly Portrait[]> => (await readGame(slug)).roles.find((r) => r.id === roleId)?.portraits ?? [];

beforeAll(() => {
  store = must(processKernel(path.join(ROOT, "kernel.sqlite"))).store;
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("what a portraits ask prices", () => {
  it("is the speaking roles' four default poses and the sheet they lack, $0 on the seat", () => {
    seed(game("price"));
    expect(must(askArt("price", { kind: "portraits" }, { store }))).toMatchObject({ units: 5, usd: 0, what: "1 role, 4 portraits + 1 cast sheet on the Codex seat" });
    expect(must(askArt("price", { kind: "portraits", roleIds: ["tom"], poses: ["sly"] }, { store })).what).toBe("1 role, 1 portrait + 1 cast sheet on the Codex seat");
    expect(said(askArt("price", { kind: "portraits", roleIds: ["nobody"] }, { store }))).toBe("price has no role nobody");
  });

  it("leaves drawn poses out, counts a dry one as missing, and draws a role and pose named together again", () => {
    const portraits: Portrait[] = [{ pose: "neutral", blobSha: SHA("a"), at: AT }, { pose: "glad", blobSha: SHA("b"), at: AT, dry: true }];
    const g = game("gaps", { roles: [{ id: "mara", name: "Mara", card: MARA, sheetSha: SHA("5"), portraits }] });
    const poses = (s: ArtScope) => must(artWork(g, s)).portraits.map((p) => p.pose);
    expect(poses({ kind: "portraits" })).toEqual(["glad", "angry", "afraid"]);
    expect(poses({ kind: "portraits", roleIds: ["mara"] })).toEqual(["glad", "angry", "afraid"]);
    expect(poses({ kind: "portraits", poses: ["neutral", "sad"] })).toEqual(["sad"]);
    expect(must(artWork(g, { kind: "portraits", roleIds: ["mara"], poses: ["neutral"] })).portraits).toEqual([{ roleId: "mara", pose: "neutral", was: SHA("a") }]);
  });

  it("splits a cast over one job fewer than the seat has slots, each role behind its own sheet", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const roles = ids.map((id) => ({ id, name: id, card: `${id}, a ferryman` }));
    seed(game("cast", { roles }));
    const ask = must(askArt("cast", { kind: "portraits", roleIds: ids }, { store }));
    expect(ask.what).toBe("8 roles, 32 portraits + 8 cast sheets on the Codex seat, as 3 jobs side by side on 3 of the seat's 4 slots");
    const c = must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }));
    if (c.kind !== "launched") throw new Error("stale");
    expect(c.jobIds).toHaveLength(LANE_CAPACITY["seat.text"] - 1);
    const reqs = c.jobIds.map((id) => must(artRequestOf(store, id)));
    for (const r of reqs) expect(new Set((r.portraits ?? []).map((p) => p.roleId))).toEqual(new Set(r.sheets));
    expect(reqs.flatMap((r) => r.sheets).sort()).toEqual(ids);
    const one: PortraitRef = { roleId: "a", pose: "glad" };
    expect(portraitChunks({ sheets: [], portraits: [one] }, 3)).toEqual([{ sheets: [], portraits: [one] }]);
  });
});

describe("the words of a portrait", () => {
  it("restates the whole card in every pose, each with its own expression", () => {
    const role = { id: "mara", name: "Mara", card: MARA };
    const all = POSES.map((p) => portraitPrompt(role, p, LOOK));
    for (const p of all) expect(p).toContain(MARA);
    expect(new Set(all).size).toBe(POSES.length);
    expect(all[0]).not.toMatch(/transparent|cut-?out/i);
  });

  it("is drawn in the picked art style, its words first", async () => {
    const look = { art: [{ id: "art-woodcut", name: "Woodcut", origin: "agent" as const, look: WOODCUT }], pickedArt: "art-woodcut" };
    seed(game("styled", { look }));
    const f = fakes();
    await run("styled", { kind: "portraits", poses: ["glad"] }, "live", f.engines);
    expect(f.draws[1]?.prompt.startsWith(`The look: ${WOODCUT}.`)).toBe(true);
    expect(f.draws[1]?.prompt).not.toContain(LOOK);
  });
});

describe("a dry run", () => {
  it("lands the sheet and four stand-ins marked dry, which a live ask still has to draw", async () => {
    seed(game("dry"));
    await run("dry", { kind: "portraits" }, "dry");
    expect((await held("dry")).map((p) => [p.pose, p.dry])).toEqual(FOUR.map((p) => [p, true]));
    expect((await readGame("dry")).roles[0]?.sheetSha).toBeDefined();
    const f = fakes();
    await run("dry", { kind: "portraits" }, "live", f.engines);
    expect(f.draws).toHaveLength(4);
    expect((await held("dry")).map((p) => [p.pose, "dry" in p])).toEqual(FOUR.map((p) => [p, false]));
    expect(said(askArt("dry", { kind: "portraits" }, { store }))).toBe("dry: nothing to draw for portraits");
  });

  it("never replaces a drawn portrait, and the same receipt can then be confirmed live, once", async () => {
    seed(game("rehearse"));
    await run("rehearse", { kind: "portraits", poses: ["glad"] }, "live", fakes().engines);
    const before = await held("rehearse");
    const scope: ArtScope = { kind: "portraits", roleIds: ["mara"], poses: ["glad"] };
    const dry = await run("rehearse", scope, "dry");
    expect(await held("rehearse")).toEqual(before);
    const live = await run("rehearse", scope, "live", fakes().engines);
    expect(live).toEqual([`${dry[0] ?? ""}:live`]);
    const after = await held("rehearse");
    expect(after).toHaveLength(1);
    expect(after[0]?.blobSha).not.toBe(before[0]?.blobSha);
  });
});

describe("live, with a fake seat and a fake eye", () => {
  it("draws the sheet, then each pose square against it alone; a drifting identity buys one redraw", async () => {
    seed(game("live"));
    const f = fakes(["holds", "drifts", "holds"]);
    const [jobId] = await run("live", { kind: "portraits" }, "live", f.engines);
    // 1 sheet + 4 poses + 1 redraw (glad).
    expect(f.draws.map((d) => [d.aspect, d.refs])).toEqual([["1:1", 0], ...Array.from({ length: 5 }, () => ["1:1", 1])]);
    expect(f.draws[3]?.prompt).toBe(f.draws[2]?.prompt);
    expect(f.eyes).toHaveLength(5);
    expect(f.eyes[0]).toContain("the reference sheet of who Mara should be");
    expect((await held("live")).map((p) => p.pose)).toEqual(FOUR);
    // Driven again, the job draws nothing.
    const again = fakes();
    await driveArt(store, jobId ?? "", { dryOnly: false, engines: again.engines });
    expect(again.draws).toHaveLength(0);
  });

  it("stops at one redraw when both drift, and keeps the first", async () => {
    seed(game("both"));
    const f = fakes(["drifts", "drifts"]);
    const firstOf: string[] = [];
    await run("both", { kind: "portraits", poses: ["angry"] }, "live", f.engines);
    for (const e of f.eyes) firstOf.push((await held("both"))[0]?.blobSha.slice(2) ?? "", e);
    expect(f.draws).toHaveLength(3);
    expect(f.eyes[0]).toContain(firstOf[0]);
    expect(f.eyes[1]).not.toContain(firstOf[0]);
  });

  it("replaces only the pose asked for again, and each ask again is a new receipt", async () => {
    seed(game("again"));
    await run("again", { kind: "portraits" }, "live", fakes().engines);
    const scope: ArtScope = { kind: "portraits", roleIds: ["mara"], poses: ["angry"] };
    const one = await held("again");
    const jobs = [...(await run("again", scope, "live", fakes().engines)), ...(await run("again", scope, "live", fakes().engines))];
    expect(new Set(jobs).size).toBe(2);
    const two = await held("again");
    expect(two.map((p) => p.pose)).toEqual(FOUR);
    expect(two.map((p, i) => p.blobSha === one[i]?.blobSha)).toEqual([true, true, false, true]);
  });

  it("draws nothing over a portrait that landed after the ask (a killed job run again)", async () => {
    seed(game("killed", { roles: [{ id: "mara", name: "Mara", card: MARA }] }));
    const ask = must(askArt("killed", { kind: "portraits", poses: ["glad"] }, { store }));
    const c = must(confirmAsk(ask.receiptId, "live", { store, dryOnly: false }));
    if (c.kind !== "launched") throw new Error("stale");
    seed(game("killed", { roles: [{ id: "mara", name: "Mara", card: MARA, sheetSha: SHA("5"), portraits: [{ pose: "glad", blobSha: SHA("b"), at: AT }] }] }));
    const f = fakes();
    expect(must(await driveArt(store, c.jobIds[0] ?? "", { dryOnly: false, engines: f.engines })).outcome).toBe("done");
    expect(f.draws).toHaveLength(0);
    expect((await held("killed"))[0]?.blobSha).toBe(SHA("b"));
  });
});

describe("the agent door", () => {
  it("takes a portraits scope with roles and poses, and refuses a pose the game does not know", () => {
    const op = GAMES_WRITE_OPS.find((x) => x.op === "ask_art");
    const takes = (scope: object) => op?.input.safeParse({ slug: "price", scope }).success;
    expect([takes({ kind: "portraits" }), takes({ kind: "portraits", roleIds: ["mara"], poses: ["sly", "tired"] }), takes({ kind: "portraits", poses: ["bored"] }), takes({ kind: "portraits", poses: [] })]).toEqual([true, true, false, false]);
  });
});

describe("the request", () => {
  const base = { slug: "x1", receiptId: "r", sheets: ["mara"], plates: [], variants: [], by: "op", estimates: { draw: { seconds: 1, usd: 0 } } };
  it("plans portrait:<roleId>:<pose> after the sheet, and still reads a request made before portraits", () => {
    const req = must(parseArtRequest({ ...base, portraits: [{ roleId: "mara", pose: "sly" }] }));
    expect(artPlan(req, new Map()).map((s) => s.name)).toEqual(["sheet:mara", "portrait:mara:sly"]);
    expect(artPlan(must(parseArtRequest(base)), new Map()).map((s) => s.name)).toEqual(["sheet:mara"]);
    expect(parseArtRequest({ ...base, portraits: [{ roleId: "mara", pose: "bored" }] }).ok).toBe(false);
  });
});
