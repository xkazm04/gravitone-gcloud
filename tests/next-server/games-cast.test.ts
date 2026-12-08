// CASTING A GAME ROLE (spark games S2 WP4): the production casting round owned by a game role. A DRY round on a temp
// kernel and a temp GAMES_STORE_DIR - fetch throws if anything reaches the network - gives stand-in previews; the
// owner's pick launches the create job, whose ending writes Role.voiceId into game.json. No vendor, no ffmpeg.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const osm = process.getBuiltinModule("node:os");
  const p = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(p.join(osm.tmpdir(), "gt-games-cast-"));
  process.env["GAMES_STORE_DIR"] = p.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = p.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  return dir;
});

import { ok } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { runJob } from "@gt/kernel/job-run";

import { auditionOf, pickGameVoice, requestGameVoiceRound } from "../../lib/games/cast.ts";
import { castRole } from "../../lib/games/acts.ts";
import { readGame } from "../../lib/games/store.ts";
import { effectsFor } from "../../lib/producers/extract.ts";
import { productionVoicesProducer, voiceRoundOf, voicesRequestOf } from "../../lib/producers/productionVoices.ts";

const OP = { kind: "operator", id: "op" } as const;
const AT = "2026-11-22T10:00:00.000Z";
const HEARD = "2026-11-22T11:00:00.000Z";
const LINE = "The lamps are out on Gantry Row, and the inspector's boots are on the stair. Hand me the letter and say nothing.";

function game(extra: Partial<Game> = {}): Game {
  return {
    slug: "lamps",
    title: "Lamps",
    concepts: [],
    start: "s-1",
    flags: [],
    roles: [
      { id: "marrow", name: "Marrow", card: "An old dock automaton, rust-red plating, one cracked lamp eye." },
      { id: "pip", name: "Pip", card: "A young courier automaton." },
    ],
    locations: [{ id: "docks", name: "Docks", card: "Wet docks." }],
    screens: [
      { id: "s-1", title: "Stair", happens: "Boots on the stair.", locationId: "docks", roleIds: ["marrow"], lines: [{ id: "l1", roleId: "marrow", text: LINE, takes: [] }, { id: "l2", roleId: "pip", text: "Now?", takes: [] }], choices: [] },
    ],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
}

function seed(g: Game): void {
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

let k: Kernel;
const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const run = (jobId: string) => runJob(effectsFor(k.store, k.store.location), productionVoicesProducer({ store: () => ok(k.store) }), jobId, { dryOnly: true });

beforeAll(() => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "gt-games-cast-k-"));
  k = must(openKernel(path.join(dir, "k.sqlite"), { snapshotDir: dir }));
  vi.stubGlobal("fetch", async () => {
    throw new Error("a dry round must not reach the network");
  });
});

afterAll(() => {
  k.close();
  vi.unstubAllGlobals();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("a dry casting round for a game role", () => {
  it("auditions the role's own lines, launches on the receipt's token, and the pick's ending writes voiceId", async () => {
    seed(game());
    expect(auditionOf(game(), "marrow")).toBe(LINE);
    const ask = { slug: "lamps", roleId: "marrow", roundId: "round-1", mode: "dry" as const, by: "op", actor: OP, dryOnly: true };
    const receipt = must(requestGameVoiceRound(k.store, ask));
    if (receipt.kind !== "receipt") throw new Error("expected a receipt");
    const launched = must(requestGameVoiceRound(k.store, { ...ask, token: receipt.receipt.token }));
    if (launched.kind !== "launched") throw new Error("expected a launch");
    expect(launched.jobId).toBe("job:production-voices:game-lamps:marrow:round-1");
    const req = must(voicesRequestOf(k.store, launched.jobId));
    expect(req).toMatchObject({ act: "round", owner: { kind: "game", slug: "lamps", roleId: "marrow" }, script: LINE });
    expect("productionId" in req).toBe(false);

    const report = must(await run(launched.jobId));
    expect(report.outcome).toBe("done");
    expect(must(voiceRoundOf(k.store, launched.jobId)).dry).toBe(true);
    expect((await readGame("lamps")).roles[0]?.voiceId).toBeUndefined();

    const picked = must(pickGameVoice(k.store, { roundJobId: launched.jobId, candidateId: "voice-2", heardAt: HEARD, by: "op", actor: OP, mode: "dry", dryOnly: true }));
    expect(must(voicesRequestOf(k.store, picked.jobId))).toMatchObject({ act: "create", owner: { kind: "game", slug: "lamps", roleId: "marrow" }, name: "Marrow" });
    expect(must(await run(picked.jobId)).outcome).toBe("done");
    const g = await readGame("lamps");
    expect(g.roles.find((r) => r.id === "marrow")).toMatchObject({ voiceId: "dry-voice-voice-2", voiceDry: true });
    expect(g.roles.find((r) => r.id === "pip")?.voiceId).toBeUndefined();
    // The real voice that replaces the stand-in drops its mark.
    must(await castRole("lamps", "marrow", { voiceId: "RealVoice0123456789x", dry: false }));
    const cast = (await readGame("lamps")).roles[0];
    expect([cast?.voiceId, cast !== undefined && "voiceDry" in cast]).toEqual(["RealVoice0123456789x", false]);
  });

  it("refuses a role too short to audition, a narrator with no lines, an unknown role and a read-only game", () => {
    seed(game({ slug: "short" }));
    const base = { roundId: "r", mode: "dry" as const, by: "op", actor: OP, dryOnly: true };
    const short = requestGameVoiceRound(k.store, { ...base, slug: "short", roleId: "pip" });
    expect(short.ok ? "ok" : short.error.message).toBe("short: Pip has 4 characters of lines; an audition needs 100");
    expect(requestGameVoiceRound(k.store, { ...base, slug: "short", roleId: "narrator" }).ok).toBe(false);
    const unknown = requestGameVoiceRound(k.store, { ...base, slug: "short", roleId: "bob" });
    expect(unknown.ok ? "ok" : unknown.error.code).toBe("not-found");
    seed(game({ slug: "theirs", readOnly: { owner: "dev-desk", ownerName: "desk", at: AT } }));
    const ro = requestGameVoiceRound(k.store, { ...base, slug: "theirs", roleId: "marrow" });
    expect(ro.ok ? "ok" : ro.error.message).toBe("theirs is read-only here: the device desk owns it");
  });
});
