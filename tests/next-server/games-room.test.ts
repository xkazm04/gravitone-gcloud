// THE /games READ PORT AND THE SEED (spark games S2 WP4). A material folder of a 3-screen game and 3 synthetic pictures
// (plus a plate and a sheet) seeds a temp store and a temp blob root: every screen gets variant v1 with its refs, a
// second run writes nothing. The real side's room then carries beats, acts, counts and picture URLs for bytes that are
// here, and no URL for a sha whose bytes are not. The fixture side draws no picture at all. Nothing opens foundry-out.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const osm = process.getBuiltinModule("node:os");
  const p = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(p.join(osm.tmpdir(), "gt-games-room-"));
  process.env["GAMES_STORE_DIR"] = p.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = p.join(dir, "store", "gravitone.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  return dir;
});

import type { Game, Screen } from "@gt/domain/game";

import { fixtureGames } from "../../app/(studio)/games/_port/fixture.ts";
import { realGames } from "../../app/(studio)/games/_port/real.ts";
import { pictureUrl } from "../../app/(studio)/games/_port/types.ts";
import { mutateGame } from "../../lib/games/store.ts";
import { seedGame } from "../../lib/games/seed.ts";

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const AT = "2026-11-22T10:00:00.000Z";
const BLOBS = path.join(ROOT, "store", "blobs");
const screen = (id: string, choices: Screen["choices"], extra: Partial<Screen> = {}): Screen => ({ id, title: `Screen ${id}`, happens: `On ${id}.`, locationId: "docks", roleIds: ["pip", "narrator"], lines: [{ id: `l${id.slice(2)}`, roleId: "pip", text: "Go.", takes: [] }], choices, ...extra });

const MATERIAL: Game = {
  slug: "tiny-quarter",
  title: "Tiny quarter",
  concepts: [{ id: "c-1", title: "Tiny", premise: "A courier.", look: "Ink and watercolour noir.", roles: [{ name: "Pip", card: "A courier automaton." }], picked: true }],
  start: "s-1",
  flags: [],
  roles: [{ id: "pip", name: "Pip", card: "A courier automaton, teapot dome." }],
  locations: [{ id: "docks", name: "Docks", card: "Wet docks." }],
  screens: [screen("s-1", [{ id: "c1", label: "On", to: "s-2" }, { id: "c2", label: "Run", to: "s-101" }]), screen("s-2", [{ id: "c3", label: "On", to: "s-101" }]), screen("s-101", [], { ending: { kind: "good", name: "Out" } })],
  createdAt: AT,
  updatedAt: AT,
};

/** A distinct byte string per picture: the store reads bytes, never decodes them. */
const png = (n: number): Buffer => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, n)]);

function material(): string {
  const dir = path.join(ROOT, "material");
  mkdirSync(path.join(dir, "stills", "img"), { recursive: true });
  writeFileSync(path.join(dir, "game.json"), JSON.stringify(MATERIAL));
  ["s-1", "s-2", "s-101"].forEach((id, i) => writeFileSync(path.join(dir, "stills", "img", `screen-${id}.png`), png(i + 1)));
  writeFileSync(path.join(dir, "stills", "img", "plate-docks.png"), png(10));
  writeFileSync(path.join(dir, "stills", "img", "sheet-pip.png"), png(11));
  writeFileSync(path.join(dir, "stills", "queue1.json"), JSON.stringify([{ name: "screen-s-2", prompt: "Animated film still, the drawn prompt." }]));
  return dir;
}

describe("the seed", () => {
  it("imports 3 pictures as v1 with refs, the plate and the sheet, with 0 findings; a second run writes nothing", async () => {
    const dir = material();
    const o = { material: dir, gamesRoot: path.join(ROOT, "games"), blobRoot: BLOBS };
    const r = await seedGame(o);
    if (!r.ok) throw r.error;
    expect(r.value).toMatchObject({ slug: "tiny-quarter", created: true, written: true, screens: 3, pictured: 3, plates: 1, sheets: 1, blobs: { added: 5, held: 0 }, missing: [], findings: [] });
    const g = JSON.parse(readFileSync(path.join(ROOT, "games", "tiny-quarter", "game.json"), "utf8")) as Game;
    expect(g.screens.map((s) => s.image?.variants.map((v) => [v.id, v.refs]))).toEqual([[["v1", ["plate:docks", "sheet:pip"]]], [["v1", ["plate:docks", "sheet:pip"]]], [["v1", ["plate:docks", "sheet:pip"]]]]);
    expect(g.screens[1]?.image?.variants[0]?.prompt).toBe("Animated film still, the drawn prompt.");
    expect(g.screens[0]?.image?.variants[0]?.prompt).toContain("Image 1 is Docks.");
    expect(g.screens.every((s) => s.image?.picked === "v1")).toBe(true);
    expect(g.locations[0]?.plateSha).toMatch(/^[a-f0-9]{64}$/);
    const again = await seedGame(o);
    if (!again.ok) throw again.error;
    expect(again.value).toMatchObject({ created: false, written: false, pictured: 3 });
    expect(JSON.parse(readFileSync(path.join(ROOT, "games", "tiny-quarter", "game.json"), "utf8"))).toEqual(g);
  });
});

describe("the real side's room", () => {
  it("derives beats, acts and counts, and serves a URL for each picture whose bytes are here", async () => {
    const room = await realGames.room("tiny-quarter");
    if (room === undefined) throw new Error("no room");
    expect(room.side).toBe("real");
    expect(room.screens.map((s) => [s.id, s.beat, s.act, s.from])).toEqual([
      ["s-1", 0, 1, []],
      ["s-2", 1, 1, ["s-1"]],
      ["s-101", 2, 2, ["s-1", "s-2"]],
    ]);
    expect(room.longest).toBe(3);
    expect(room.acts.map((a) => [a.act, a.screens, a.firstBeat, a.lastBeat])).toEqual([
      [1, 2, 0, 1],
      [2, 1, 2, 2],
    ]);
    expect(room.departments).toMatchObject({ screens: 3, drawn: 3, picked: 3, variants: 3, lines: 3, voiced: 0, waiting: { lines: 3, voices: 1 }, uncast: 1 });
    expect(room.speakers.map((s) => [s.id, s.lines, s.screens])).toEqual([["pip", 3, ["s-1", "s-2", "s-101"]]]);
    const pic = room.screens[0]?.picture;
    expect(pic?.variantId).toBe("v1");
    expect(pic?.url).toBe(`/api/blob/${pic?.sha}?type=image%2Fpng`);
    expect(pictureUrl(pic, 640)).toBe(`/api/blob/${pic?.sha}?type=image%2Fpng&w=640`);
    expect(room.plates["docks"]?.url).toMatch(/^\/api\/blob\//);
    expect(room.sheets["pip"]?.url).toMatch(/^\/api\/blob\//);
    expect(room.findings).toEqual([]);
    expect(room.stage).toBe("cast");
    expect(await realGames.room("nobody-here")).toBeUndefined();
    expect((await realGames.listGames()).map((r) => [r.slug, r.screens, r.cover?.url !== undefined])).toEqual([["tiny-quarter", 3, true]]);
  });

  it("a sha whose bytes are not on this device keeps its sha and has no URL; a read-only game shows its owner", async () => {
    const missing = "e".repeat(64);
    const s = await mutateGame("tiny-quarter", (g) => ({ ok: true, value: { ...g, screens: g.screens.map((x) => (x.id === "s-2" ? { ...x, image: { variants: [{ id: "v1", blobSha: missing, prompt: "p", refs: ["plate:docks"], at: AT }], picked: "v1" } } : x)) } }));
    if (!s.ok) throw s.error;
    writeFileSync(path.join(ROOT, "games", "tiny-quarter", "game.json"), JSON.stringify({ ...s.value.game, readOnly: { owner: "dev-desk", ownerName: "desk", at: AT } }));
    const room = await realGames.room("tiny-quarter");
    expect(room?.screens[1]?.picture).toEqual({ sha: missing, variantId: "v1" });
    expect(pictureUrl(room?.screens[1]?.picture, 320)).toBeUndefined();
    expect(room?.readOnly).toEqual({ owner: "dev-desk", ownerName: "desk", at: AT });
  });
});

describe("the fixture side", () => {
  it("serves its authored game with every picture absent and no findings", async () => {
    const rows = await fixtureGames.listGames();
    expect(rows.map((r) => r.slug)).toContain("the-tide-clock");
    const room = await fixtureGames.room("the-tide-clock");
    if (room === undefined) throw new Error("no fixture room");
    expect(room.side).toBe("fixture");
    expect(room.findings).toEqual([]);
    expect(room.screens.filter((s) => s.picture !== undefined).map((s) => s.picture?.url)).toEqual([undefined, undefined]);
    expect(room.departments).toMatchObject({ screens: 8, drawn: 2, voiced: 1, stale: 0 });
    expect(room.longest).toBe(5);
    expect(await fixtureGames.room("nobody-here")).toBeUndefined();
  });
});
