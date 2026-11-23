// THE PICKED ART STYLE IN NEW DRAWS (spark games S3 WP-L4) - lib/games/jobs.ts askArt/confirmAsk and the game-art
// producer over a temp kernel and a temp GAMES_STORE_DIR, through the real store. A game holding a picked art style
// prices its screens "in <style>", composes every new variant, plate and sheet in the style's words (the look first),
// and records the style on each new variant (`artId`); a game with no pick draws in the concept's words and records
// none. Pictures already drawn are never redrawn. The room's art input then counts the drawn screens by the look they
// were drawn in (_look/drawn.ts), and the input bay shows the counts. No vendor, no seat: DRY draws stand-ins.

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-game-art-picked-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game, Screen } from "@gt/domain/game";
import type { ArtStyle } from "@gt/domain/gameLook";
import { closeProcessKernel, processKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";

import { LookDeskProvider } from "../../app/(studio)/games/[slug]/_look/desk.tsx";
import { drawnLooks } from "../../app/(studio)/games/[slug]/_look/drawn.ts";
import { InputBay } from "../../app/(studio)/games/[slug]/_look/InputBay.tsx";
import { artWork } from "../../lib/games/draw.ts";
import { askArt, confirmAsk } from "../../lib/games/jobs.ts";
import { readGame } from "../../lib/games/store.ts";
import { driveArt } from "../../lib/producers/gameArt.ts";

const AT = "2026-11-23T10:00:00.000Z";
const SHA = (c: string): string => c.repeat(64);
const LOOK = "hand-painted gouache, muted teal and rust palette, 1970s rural Scandinavia, 35 mm lens";
const WOODCUT: ArtStyle = { id: "art-woodcut", name: "Woodcut broadside", origin: "agent", look: "Black-and-white woodcut, heavy carved line, one spot colour of oxblood" };
const TIN: ArtStyle = { id: "art-tin", name: "Tin icons", origin: "agent", look: "Egg tempera on dented tin plates, amber leaf, thin dark contour" };

function screen(n: number, drawn: boolean): Screen {
  const image = drawn ? { image: { variants: [{ id: "v1", blobSha: SHA("a"), prompt: "p", refs: ["plate:dock"], at: AT }], picked: "v1" } } : {};
  return { id: `s-${n}`, title: `Screen ${n}`, happens: `Moment ${n}: the bell rings on the dock.`, locationId: "dock", roleIds: [], lines: [], choices: [], ...image };
}

function game(slug: string, picked: string | undefined): Game {
  return {
    slug,
    title: "The Ferry House",
    concepts: [{ id: "c-1", title: "The Ferry House", premise: "A storm strands strangers.", look: LOOK, roles: [{ name: "Mara", card: "Mara Venn, 34, auburn bob" }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [],
    locations: [{ id: "dock", name: "The dock", card: "A wooden ferry dock in a fjord" }],
    // s-1 was drawn before any pick (no artId): it is never redrawn.
    screens: [screen(1, true), screen(2, false), screen(3, false)],
    look: { art: [WOODCUT, TIN], ...(picked === undefined ? {} : { pickedArt: picked }) },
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

async function drawDry(slug: string, screenIds: string[]): Promise<Game> {
  const ask = must(askArt(slug, { kind: "screens", screenIds }, { store }));
  const c = must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }));
  if (c.kind !== "launched") throw new Error("stale");
  for (const id of c.jobIds) {
    const report = must(await driveArt(store, id, { dryOnly: true }));
    expect(report.outcome, report.reason ?? report.job?.error?.message).toBe("done");
  }
  return readGame(slug);
}

beforeAll(() => {
  store = must(processKernel(path.join(ROOT, "kernel.sqlite"))).store;
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("a game with a picked art style", () => {
  it("prices its screens in the style, by name", () => {
    seed(game("woodcut", WOODCUT.id));
    const ask = must(askArt("woodcut", { kind: "screens" }, { store }));
    expect(ask.what).toBe("2 screens, 6 variants + 1 location plate in Woodcut broadside on the Codex seat");
  });

  it("composes every new variant and plate in the style's words, the look first", () => {
    const w = must(artWork(game("woodcut", WOODCUT.id), { kind: "screens" }));
    expect(w.look).toEqual({ words: WOODCUT.look, artId: WOODCUT.id, name: WOODCUT.name });
    const plain = must(artWork(game("plain", undefined), { kind: "screens" }));
    expect(plain.look).toEqual({ words: LOOK });
    expect(w.digest).not.toBe(plain.digest);
  });

  it("draws in the style and records it on each new variant; the screen drawn before is not redrawn", async () => {
    const g = await drawDry("woodcut", ["s-2", "s-3"]);
    const [s1, s2, s3] = g.screens;
    expect(s1?.image?.variants).toEqual(game("woodcut", WOODCUT.id).screens[0]?.image?.variants);
    for (const s of [s2, s3]) {
      expect(s?.image?.variants.map((v) => v.artId)).toEqual([WOODCUT.id, WOODCUT.id, WOODCUT.id]);
      for (const v of s?.image?.variants ?? []) {
        expect(v.prompt.startsWith(`The look: ${WOODCUT.look}.`)).toBe(true);
        expect(v.prompt).not.toContain(LOOK);
      }
    }
  });

  it("with no pick, draws in the concept's words and records no style", async () => {
    seed(game("plain", undefined));
    const g = await drawDry("plain", ["s-2"]);
    const v = g.screens[1]?.image?.variants ?? [];
    expect(v.map((x) => x.artId)).toEqual([undefined, undefined, undefined]);
    expect(v[0]?.prompt).toContain(`The look: ${LOOK}.`);
  });
});

describe("the drawn counts on the art input", () => {
  it("counts the drawn screens by the look they were drawn in; one drawn before any pick is the game's own", async () => {
    const g = await readGame("woodcut");
    expect(drawnLooks(g, g.look?.art ?? [])).toEqual([
      { id: "art-own", name: "The Ferry House", n: 1 },
      { id: WOODCUT.id, name: WOODCUT.name, n: 2 },
    ]);
  });

  it("the input bay shows each input's count, and on the patched one every other look screens are drawn in", async () => {
    const g = await readGame("woodcut");
    const drawn = drawnLooks(g, g.look?.art ?? []);
    const never = (): Promise<never> => Promise.reject(new Error("pressed during a server render"));
    const desk = { slug: "woodcut", jobs: [], refresh: () => undefined, askArtSample: never, askOrnaments: never, confirm: never };
    const html = renderToStaticMarkup(h(LookDeskProvider, { value: desk, children: h(InputBay, { art: [WOODCUT, TIN], picked: TIN.id, standIn: [], elsewhere: "elsewhere", drawn, onPatch: () => undefined }) }));
    expect(html).toContain("2 screens drawn in Woodcut broadside");
    expect(html).toContain("2 drawn in Woodcut broadside");
    expect(html).toContain("1 drawn in The Ferry House");
  });
});
