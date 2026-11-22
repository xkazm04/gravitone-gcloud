// A GAME'S PICTURES (spark games WP3) - lib/games/jobs.ts askArt/confirmAsk and the game-art producer over a temp kernel
// and a temp GAMES_STORE_DIR, through WP1's real store.
// Dry: a 6-screen game prices 6 x 3 variants + the sheets and plates they need, and its stand-ins land with their refs.
// Live, with fakes: the REAL drawCodex over a fake spawn proves the prompt arrives whole on stdin and only flags and
// quoted paths reach the command line; a fake eye that reads drift buys exactly one redraw. No vendor, no seat.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-game-art-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game, Screen } from "@gt/domain/game";
import { queryEvents } from "@gt/kernel/events-query";
import { closeProcessKernel, processKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";

import { artWork, screenPrompt } from "../../lib/games/draw.ts";
import { askArt, confirmAsk, GAME_ASK_EVENT, type GameAsk } from "../../lib/games/jobs.ts";
import { readGame } from "../../lib/games/store.ts";
import { drawCodex } from "../../lib/imaging/local/codex.ts";
import { driveArt } from "../../lib/producers/gameArt.ts";
import { producers } from "../../lib/producers/registry.ts";
import { standIdea } from "../../lib/producers/scoutIdeaActs.ts";

const AT = "2026-11-22T10:00:00.000Z";
const MARA = "Mara Venn, 34, auburn bob, freckles, a green wool coat over a grey jumper; dry wit, watches before she speaks";
const TOM = "Tom Ash, 51, shaved head, a thick grey beard, a canvas work jacket; slow, kind, carries a lantern";
const KIT = "Kit, 9, a mop of black curls, a yellow raincoat two sizes too big; curious, quick";
const LOOK = "hand-painted gouache, muted teal and rust palette, 1970s rural Scandinavia, 35 mm lens";

function screen(n: number, loc: string, roleIds: string[]): Screen {
  return { id: `s-${n}`, title: `Screen ${n}`, happens: `Moment ${n}: the lantern gutters as the storm reaches the ferry house.`, locationId: loc, roleIds, lines: [], choices: n < 6 ? [{ id: `c-${n}`, label: "Go on", to: `s-${n + 1}` }] : [], ...(n === 6 ? { ending: { kind: "neutral" as const, name: "Dawn" } } : {}) };
}

function game(slug: string): Game {
  return {
    slug,
    title: "The Ferry House",
    concepts: [{ id: "c-1", title: "The Ferry House", premise: "A storm strands three strangers at a ferry house.", look: LOOK, roles: [{ name: "Mara", card: MARA }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [
      { id: "mara", name: "Mara", card: MARA },
      { id: "tom", name: "Tom", card: TOM },
      { id: "kit", name: "Kit", card: KIT },
    ],
    locations: [
      { id: "dock", name: "The dock", card: "A wooden ferry dock in a fjord, tar-black pilings, a bell on a post" },
      { id: "house", name: "The ferry house", card: "A one-room waiting house, a stove, benches, a timetable board" },
    ],
    screens: [screen(1, "dock", ["mara"]), screen(2, "dock", ["mara", "tom"]), screen(3, "house", ["tom", "mara", "kit"]), screen(4, "house", []), screen(5, "house", ["narrator", "mara"]), screen(6, "dock", ["kit"])],
    createdAt: AT,
    updatedAt: AT,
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

beforeAll(() => {
  store = must(processKernel(path.join(ROOT, "kernel.sqlite"))).store;
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("askArt and its dry confirm over a 6-screen game", () => {
  let ask: GameAsk;

  it("prices 6 screens x 3 variants and the sheets and plates they need, $0 on the seat", () => {
    seed(game("ferry"));
    ask = must(askArt("ferry", { kind: "screens" }, { store }));
    // Sheets: the foreground roles only (Kit is third on s-3, but alone - so foreground - on s-6).
    expect(ask).toMatchObject({ producer: "game-art", units: 18 + 3 + 2, usd: 0 });
    expect(ask.what).toBe("6 screens, 18 variants + 3 cast sheets + 2 location plates on the Codex seat");
  });

  it("asks the same twice and gets the same receipt; the agent cannot confirm it", () => {
    const agent = { kind: "agent" as const, id: "game-agent" };
    const other = must(askArt("ferry", { kind: "cast" }, { store, actor: agent }));
    const rec = must(queryEvents(store, { type: [GAME_ASK_EVENT], subject: { kind: "game-ask", id: other.receiptId }, limit: 1 })).events[0];
    expect(rec?.actor).toEqual(agent);
    expect(must(askArt("ferry", { kind: "screens" }, { store })).receiptId).toBe(ask.receiptId);
    const r = confirmAsk(ask.receiptId, "dry", { store, actor: { kind: "agent", id: "game-agent" } });
    expect(r.ok ? "launched" : r.error.message).toBe("a game's receipt is confirmed by its owner, never by the agent that asked for it");
    const live = confirmAsk(ask.receiptId, "live", { store, dryOnly: true });
    expect(live.ok ? "armed" : live.error.code).toBe("refused");
  });

  it("confirm dry launches one job whose stand-ins land with refs plate:<loc>, sheet:<role> (at most 3)", async () => {
    const c = must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }));
    if (c.kind !== "launched") throw new Error("stale");
    expect(c.jobIds).toHaveLength(1);
    expect(must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }))).toEqual(c);
    const report = must(await driveArt(store, c.jobIds[0] as string, { dryOnly: true }));
    expect(report.outcome, report.reason ?? report.job?.error?.message).toBe("done");
    const g = await readGame("ferry");
    expect(g.roles.map((r) => r.sheetSha !== undefined)).toEqual([true, true, true]);
    expect(g.locations.every((l) => l.plateSha !== undefined)).toBe(true);
    for (const s of g.screens) {
      expect(s.image?.variants.map((v) => v.id)).toEqual(["v1", "v2", "v3"]);
      for (const v of s.image?.variants ?? []) {
        expect(v.refs.length).toBeLessThanOrEqual(3);
        expect(v.refs[0]).toBe(`plate:${s.locationId}`);
        expect(v.drift).toBeUndefined();
      }
    }
    expect(g.screens[2]?.image?.variants[0]?.refs).toEqual(["plate:house", "sheet:tom", "sheet:mara"]);
    expect(g.screens[3]?.image?.variants[0]?.refs).toEqual(["plate:house"]);
    expect(g.screens[4]?.image?.variants[0]?.refs).toEqual(["plate:house", "sheet:mara"]);
    // Every role on screen has its full card restated; the third is written, never shown.
    const p = g.screens[2]?.image?.variants[1]?.prompt ?? "";
    for (const card of [MARA, TOM, KIT]) expect(p).toContain(card);
    expect(p).toContain("not the clothes in the sheets");
    expect(p).toContain("Kit is in the scene without a sheet");
  });

  it("is resumable: nothing is left to draw, and a re-drive of the same job draws nothing", async () => {
    const again = askArt("ferry", { kind: "screens" }, { store });
    expect(again.ok ? "priced" : again.error.message).toBe("ferry: nothing to draw for screens");
    const before = JSON.stringify(await readGame("ferry"));
    const c = must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }));
    if (c.kind !== "launched") throw new Error("stale");
    await driveArt(store, c.jobIds[0] as string, { dryOnly: true });
    expect(JSON.stringify(await readGame("ferry"))).toBe(before);
  });

  it("a game changed since the ask answers stale with the fresh receipt, which then launches", () => {
    const g = game("ferry-two");
    seed(g);
    const first = must(askArt("ferry-two", { kind: "cast" }, { store }));
    expect(first).toMatchObject({ units: 3, what: "3 cast sheets on the Codex seat" });
    seed({ ...g, roles: g.roles.map((r) => (r.id === "tom" ? { ...r, card: `${TOM}; a scar over one eye` } : r)) });
    const stale = must(confirmAsk(first.receiptId, "dry", { store, dryOnly: true }));
    if (stale.kind !== "stale") throw new Error("launched on a stale receipt");
    expect(stale.fresh.receiptId).not.toBe(first.receiptId);
    expect(must(confirmAsk(stale.fresh.receiptId, "dry", { store, dryOnly: true })).kind).toBe("launched");
  });

  it("refuses a game with no picked concept, and a screen it does not have", () => {
    const g = game("no-look");
    seed({ ...g, concepts: g.concepts.map(({ picked: _p, ...c }) => c) });
    const r = askArt("no-look", { kind: "screens" }, { store });
    expect(r.ok ? "priced" : r.error.message).toBe("no-look has no picked concept, so no look to draw in");
    const named = artWork(game("x1"), { kind: "screens", screenIds: ["s-99"] });
    expect(named.ok ? "ok" : named.error.message).toBe("x1 has no screen s-99");
  });
});

describe("live, with a fake seat: the arguments arrive whole and a drift buys one redraw", () => {
  it("drawCodex is handed the prompt on stdin, flags and quoted ref paths on the command line; the eye's drift redraws once", async () => {
    const g = game("ferry-live");
    seed(g);
    const ask = must(askArt("ferry-live", { kind: "screens", screenIds: ["s-2"] }, { store }));
    expect(ask.units).toBe(3 + 2 + 1);
    const c = must(confirmAsk(ask.receiptId, "live", { store, dryOnly: false }));
    if (c.kind !== "launched") throw new Error("stale");

    const calls: { cmd: string; args: readonly string[]; stdin: string }[] = [];
    const fakeSpawn = (cmd: string, args: readonly string[], opts: { readonly cwd: string }) => {
      const listeners: { close?: (code: number | null) => void } = {};
      const call = { cmd, args, stdin: "" };
      calls.push(call);
      return {
        pid: undefined,
        stdin: {
          end(s: string) {
            call.stdin = s;
            writeFileSync(path.join(opts.cwd, "still.png"), standIdea(calls.length));
            setImmediate(() => listeners.close?.(0));
          },
        },
        stderr: { on: () => undefined },
        on(ev: "error" | "close", f: ((e: Error) => void) | ((code: number | null) => void)) {
          if (ev === "close") listeners.close = f as (code: number | null) => void;
        },
        kill: () => undefined,
      };
    };
    const eyePrompts: string[] = [];
    const drifts = ['{"identity":"drifts","room":"holds","wardrobe":"holds","reason":"Tom lost his beard"}'];
    const report = must(
      await driveArt(store, c.jobIds[0] as string, {
        dryOnly: false,
        engines: {
          draw: async (prompt, o) => {
            const r = await drawCodex({ prompt, aspect: o.aspect, refs: o.refs }, { spawn: fakeSpawn, version: async () => "codex-cli test" });
            return { png: r.png };
          },
          eye: async (prompt) => {
            eyePrompts.push(prompt);
            return { ok: true, reply: drifts.shift() ?? '{"identity":"holds","room":"holds","wardrobe":"holds","reason":"all kept"}' };
          },
        },
      }),
    );
    expect(report.outcome, report.reason ?? report.job?.error?.message).toBe("done");
    const after = await readGame("ferry-live");
    const s2 = after.screens[1] as Screen;
    const look = (after.concepts[0] as { look: string }).look;
    expect(look).toBe(LOOK);
    // 2 sheets + 1 plate + 3 variants + 1 redraw = 7 seat turns.
    expect(calls).toHaveLength(7);
    for (const call of calls) {
      expect(call.cmd).toBe("codex");
      // Nothing of the prompt reaches the command line: the verb, flags, the workspace and the refs, each quoted, and
      // `-` (the prompt is read from stdin).
      for (const a of call.args) expect(["exec", "workspace-write"].includes(a) || a.startsWith("-") || /^"[^"]+"$/.test(a), a).toBe(true);
      expect(call.args.slice(-2)).toEqual(["--", "-"]);
    }
    const v1 = calls[3] as { args: readonly string[]; stdin: string };
    expect(v1.args.filter((a) => a === "-i")).toHaveLength(3);
    const want = must(screenPrompt(after, s2, "v1", LOOK));
    expect(v1.stdin).toContain(want);
    expect(s2.image?.variants.map((v) => v.prompt)).toEqual(["v1", "v2", "v3"].map((v) => must(screenPrompt(after, s2, v, LOOK))));
    // The first read drifted: one redraw, its read holds, the redraw kept and its drift recorded.
    expect(eyePrompts).toHaveLength(4);
    expect(eyePrompts[0]).toContain("reference sheet of who Mara should be");
    expect(s2.image?.variants[0]?.drift).toMatchObject({ identity: "holds", room: "holds", wardrobe: "holds", by: "fable-5.2" });
    expect(s2.image?.variants[0]?.refs).toEqual(["plate:dock", "sheet:mara", "sheet:tom"]);
  });
});

describe("the registry", () => {
  it("carries game-art on seat.text and game-lines on cloud.elevenlabs", () => {
    const keys = [...must(producers()).keys()].map(String);
    expect(keys).toContain("game-art@seat.text");
    expect(keys).toContain("game-lines@cloud.elevenlabs");
  });
});
