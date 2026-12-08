import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { beforeEach, describe, expect, it } from "vitest";

import type { ImageVariant, Screen, Take } from "@gt/domain/game";

import { landPlate, landPortrait, landSheet, landTake, landVariant } from "../../lib/games/land.ts";
import { createGame, readGame, writeGame } from "../../lib/games/store.ts";

// WHAT THE JOBS LEAVE ON A GAME (spark game-engine E1-0). The art asks run in parallel chunks beside the owner and the
// agent, so every landing here races its neighbours and all of them must be held afterwards.

const SLUG = "race";
const sha = (c: string): string => c.repeat(64);
const AT = "2026-12-08T00:00:00.000Z";
const variant = (id: string, c: string): ImageVariant => ({ id, blobSha: sha(c), prompt: "a lamp", refs: [], at: AT });
const take = (id: string, c: string): Take => ({ id, blobSha: sha(c), voiceId: "v", chars: 4, at: AT });
const screen: Screen = { id: "s-1", title: "One", happens: "x", locationId: "hall", roleIds: ["ada"], lines: [{ id: "l1", roleId: "ada", text: "Here", takes: [] }], choices: [] };

beforeEach(async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "gt-games-land-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "gravitone.sqlite");
  const { game } = await createGame(SLUG, "Race");
  await writeGame({ ...game, roles: [{ id: "ada", name: "Ada", card: "Ada, 30" }], locations: [{ id: "hall", name: "Hall", card: "a hall" }], screens: [screen] });
});

describe("parallel landings", () => {
  it("holds every variant, take, sheet and plate that landed at once", async () => {
    const all = await Promise.all([
      landVariant(SLUG, "s-1", variant("v1", "1")),
      landSheet(SLUG, "ada", sha("a")),
      landVariant(SLUG, "s-1", variant("v2", "2")),
      landTake(SLUG, "s-1", "l1", take("t1", "c")),
      landPlate(SLUG, "hall", sha("b")),
      landVariant(SLUG, "s-1", variant("v3", "3")),
    ]);
    expect(all.map((r) => r.ok)).toEqual([true, true, true, true, true, true]);
    const g = await readGame(SLUG);
    expect(g.screens[0]?.image?.variants.map((v) => v.id).sort()).toEqual(["v1", "v2", "v3"]);
    expect(g.screens[0]?.lines[0]?.takes.map((t) => t.id)).toEqual(["t1"]);
    expect(g.roles[0]?.sheetSha).toBe(sha("a"));
    expect(g.locations[0]?.plateSha).toBe(sha("b"));
  });

  it("keeps the sheet and the plate that landed first, and answers them", async () => {
    await landSheet(SLUG, "ada", sha("a"));
    await landPlate(SLUG, "hall", sha("b"));
    expect(await landSheet(SLUG, "ada", sha("d"))).toEqual({ ok: true, value: sha("a") });
    expect(await landPlate(SLUG, "hall", sha("d"))).toEqual({ ok: true, value: sha("b") });
    expect((await readGame(SLUG)).roles[0]?.sheetSha).toBe(sha("a"));
  });

  it("holds every pose that landed at once, one portrait each, the later one in its place", async () => {
    const face = (pose: "neutral" | "glad" | "angry", c: string) => ({ pose, blobSha: sha(c), at: AT });
    await Promise.all([landPortrait(SLUG, "ada", face("neutral", "1")), landPortrait(SLUG, "ada", face("glad", "2")), landSheet(SLUG, "ada", sha("a")), landPortrait(SLUG, "ada", face("angry", "3"))]);
    expect(await landPortrait(SLUG, "ada", face("glad", "4"))).toEqual({ ok: true, value: face("glad", "4") });
    expect(await landPortrait(SLUG, "ada", { ...face("glad", "5"), dry: true })).toEqual({ ok: true, value: face("glad", "4") });
    const role = (await readGame(SLUG)).roles[0];
    expect(role?.sheetSha).toBe(sha("a"));
    expect(Object.fromEntries((role?.portraits ?? []).map((p) => [p.pose, p.blobSha]))).toEqual({ neutral: sha("1"), glad: sha("4"), angry: sha("3") });
    const gone = await landPortrait(SLUG, "bo", face("glad", "1"));
    expect(gone.ok ? "ok" : gone.error.code).toBe("not-found");
  });

  it("lands one variant and one take per id, however often a killed job re-runs", async () => {
    await landVariant(SLUG, "s-1", variant("v1", "1"));
    await landVariant(SLUG, "s-1", variant("v1", "9"));
    await landTake(SLUG, "s-1", "l1", take("t1", "c"));
    await landTake(SLUG, "s-1", "l1", take("t1", "9"));
    const s = (await readGame(SLUG)).screens[0];
    expect(s?.image?.variants.map((v) => v.blobSha)).toEqual([sha("1")]);
    expect(s?.lines[0]?.takes.map((t) => t.blobSha)).toEqual([sha("c")]);
  });

  it("refuses what is gone as not-found and writes nothing", async () => {
    const before = (await readGame(SLUG)).updatedAt;
    const gone = [await landVariant(SLUG, "s-9", variant("v1", "1")), await landTake(SLUG, "s-1", "l9", take("t1", "c")), await landSheet(SLUG, "bo", sha("a")), await landPlate(SLUG, "attic", sha("a"))];
    expect(gone.map((r) => (r.ok ? "ok" : r.error.code))).toEqual(["not-found", "not-found", "not-found", "not-found"]);
    expect((await readGame(SLUG)).updatedAt).toBe(before);
  });
});
