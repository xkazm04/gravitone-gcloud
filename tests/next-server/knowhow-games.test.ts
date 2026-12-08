import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Game } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { knowhowPaths, type KnowhowGame } from "@gt/domain/knowhow";
import { parseKnowhowGame } from "@gt/domain/knowhow.game.schema";

vi.mock("server-only", () => ({}));

const { exportGames, gameSlugs } = await import("../../lib/knowhow/games.ts");
const { exportTouched } = await import("../../lib/knowhow/export.ts");
const { importKnowhow } = await import("../../lib/knowhow/import.ts");
const { localFileOf } = await import("../../lib/knowhow/media.ts");
const { emptySummary, fileOf } = await import("../../lib/knowhow/write.ts");

// Games in the know-how projection (spark games WP4b) over temp roots: one shared `knowhow/` folder (what git carries)
// and two devices, each with its own games store, kernel path (the blob store sits beside it) and local side. Device A
// owns a game and exports it; device B imports it read-only. Nothing opens foundry-out: every store env is a temp dir.

const A = { id: "dev:aaaa", name: "studio-a" };
const B = { id: "dev:bbbb", name: "laptop-b" };
const ENV = ["KNOWHOW_ROOT", "KNOWHOW_LOCAL_DIR", "PRODUCTION_FIXTURE_DIR", "GRAVITONE_STORE_PATH", "GRAVITONE_DEVICE_FILE", "GAMES_STORE_DIR"] as const;
const was: Partial<Record<(typeof ENV)[number], string>> = {};
let dir = "";

const sha = (s: string): string => createHash("sha256").update(s).digest("hex");
const PICTURE = "the bytes of s-1, variant 1";

/** Point every store at one device's temp roots (the knowhow folder is shared). */
function on(device: "a" | "b"): void {
  process.env["GAMES_STORE_DIR"] = path.join(dir, device, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, device, "store", "gravitone.sqlite");
  process.env["KNOWHOW_LOCAL_DIR"] = path.join(dir, device, "local");
  process.env["PRODUCTION_FIXTURE_DIR"] = path.join(dir, device, "production");
  process.env["GRAVITONE_DEVICE_FILE"] = path.join(dir, device, "device.json");
}

const gameFile = (slug: string): string => path.join(process.env["GAMES_STORE_DIR"] ?? "", slug, "game.json");
const knowFile = (slug: string): string => fileOf(knowhowPaths.game(slug));
const read = (file: string): string => readFileSync(file, "utf8");

function game(slug: string, over: Partial<Game> = {}): Game {
  const g = parseGame({
    slug,
    title: "The Lantern Test",
    concepts: [{ id: "c1", title: "Lanterns", premise: "A night market keeps its lamps lit.", look: "ink and gouache", roles: [{ name: "Pip", card: "a small tin robot" }], picked: true }],
    start: "s-1",
    flags: [{ name: "lamp", type: "bool", initial: false }],
    roles: [{ id: "pip", name: "Pip", card: "a small tin robot with a teapot dome", sheetSha: sha("pip sheet") }],
    locations: [{ id: "yard", name: "The Yard", card: "a cobbled yard under paper lanterns", plateSha: sha("yard plate") }],
    screens: [
      {
        id: "s-1",
        title: "The yard",
        happens: "Pip lights the first lamp.",
        locationId: "yard",
        roleIds: ["pip"],
        lines: [{ id: "l1", roleId: "pip", text: "One more lamp.", takes: [{ id: "t1", blobSha: sha("take one"), voiceId: "v-pip", chars: 14, at: "2026-11-22T10:00:00.000Z" }] }],
        choices: [{ id: "c1", label: "Light it", to: "s-2", sets: [{ flag: "lamp", op: "set", value: true }] }],
        image: { variants: [{ id: "v1", blobSha: sha(PICTURE), prompt: "Pip at the lamp.", refs: ["plate:yard", "sheet:pip"], at: "2026-11-22T10:00:00.000Z" }], picked: "v1" },
      },
      { id: "s-2", title: "Lit", happens: "The yard glows.", locationId: "yard", roleIds: [], lines: [], choices: [], ending: { kind: "good", name: "Lit" } },
    ],
    proposals: [{ id: "p1", from: "s-1", options: [0, 1, 2].map((i) => [{ id: `s-${10 + i}`, title: "Aside", happens: "A side street.", locationId: "yard", roleIds: [], lines: [], choices: [], image: { variants: [{ id: "v1", blobSha: sha(`aside ${i}`), prompt: "An aside.", refs: [], at: "2026-11-22T10:00:00.000Z" }] } }]) }],
    createdAt: "2026-11-22T09:00:00.000Z",
    updatedAt: "2026-11-22T10:00:00.000Z",
    ...over,
  });
  if (!g.ok) throw new Error(g.error.message);
  return g.value;
}

function hold(g: Game): void {
  mkdirSync(path.dirname(gameFile(g.slug)), { recursive: true });
  writeFileSync(gameFile(g.slug), `${JSON.stringify(g, null, 2)}\n`);
}

const importOn = (self: typeof B) => importKnowhow({ self, localFileOf: () => null });

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "knowhow-games-"));
  for (const k of ENV) was[k] = process.env[k];
  process.env["KNOWHOW_ROOT"] = path.join(dir, "knowhow");
});

afterEach(() => {
  for (const k of ENV) {
    if (was[k] === undefined) delete process.env[k];
    else process.env[k] = was[k];
  }
  rmSync(dir, { recursive: true, force: true });
});

describe("games in the know-how projection", () => {
  it("A exports the graph with every picture and take a MediaRef, and a second export writes nothing", () => {
    on("a");
    hold(game("lantern-test"));
    const s = emptySummary();
    exportGames(s, A, false);
    expect(s.refused).toEqual([]);
    expect(s.written).toEqual(["knowhow/games/lantern-test.json"]);
    const text = read(knowFile("lantern-test"));
    expect(text).not.toMatch(/blobSha|sheetSha|plateSha|readOnly/);
    const k = parseKnowhowGame(JSON.parse(text));
    expect(k.ok).toBe(true);
    const rec = (k as { value: KnowhowGame }).value;
    expect(rec).toMatchObject({ v: 1, slug: "lantern-test", owner: A.id, ownerName: A.name, at: "2026-11-22T10:00:00.000Z" });
    const pic = sha(PICTURE);
    expect(rec.screens[0]?.image?.variants[0]?.media).toEqual({ kind: "image", hash: pic, at: `blobs/${pic.slice(0, 2)}/${pic.slice(2)}` });
    expect(rec.screens[0]?.lines[0]?.takes[0]?.media.kind).toBe("audio");
    expect(rec.roles[0]?.sheet?.hash).toBe(sha("pip sheet"));
    expect(rec.locations[0]?.plate?.hash).toBe(sha("yard plate"));
    expect(rec.proposals?.[0]?.options[2]?.[0]?.image?.variants[0]?.media.hash).toBe(sha("aside 2"));
    expect(parseKnowhowGame({ ...rec, blobs: "bytes" }).ok).toBe(false); // the door stays strict
    const again = exportTouched("game", "lantern-test", { device: A });
    expect(again).toMatchObject({ written: [], unchanged: 1, refused: [] });
  });

  it("B imports it read-only; a second import changes nothing; the picture's bytes are absent on B but present on A", () => {
    on("a");
    hold(game("lantern-test"));
    const pic = sha(PICTURE);
    const blob = path.join(dir, "a", "store", "blobs", pic.slice(0, 2), pic.slice(2));
    mkdirSync(path.dirname(blob), { recursive: true });
    writeFileSync(blob, PICTURE);
    exportGames(emptySummary(), A, false);
    const ref = { hash: pic, at: `blobs/${pic.slice(0, 2)}/${pic.slice(2)}` };
    expect(localFileOf(ref)).toBe(blob);

    on("b");
    const first = importOn(B);
    expect(first.problems).toEqual([]);
    expect(first.created).toBe(1);
    const held = parseGame(JSON.parse(read(gameFile("lantern-test"))));
    expect(held.ok).toBe(true);
    const g = (held as { value: Game }).value;
    expect(g.readOnly).toEqual({ owner: A.id, ownerName: A.name, at: "2026-11-22T10:00:00.000Z" });
    const { readOnly: _r, ...rest } = g;
    expect(rest).toEqual(game("lantern-test"));
    expect(localFileOf(ref)).toBeNull();

    const bytes = read(gameFile("lantern-test"));
    const second = importOn(B);
    expect(second).toMatchObject({ created: 0, updated: 0, problems: [] });
    expect(read(gameFile("lantern-test"))).toBe(bytes);

    on("a");
    hold(game("lantern-test", { title: "The Lantern Test, recut", updatedAt: "2026-11-23T08:00:00.000Z" }));
    exportGames(emptySummary(), A, false);
    on("b");
    const third = importOn(B);
    expect(third.updated).toBe(1);
    expect(JSON.parse(read(gameFile("lantern-test")))).toMatchObject({ title: "The Lantern Test, recut", readOnly: { owner: A.id, at: "2026-11-23T08:00:00.000Z" } });
  });

  it("B's own game is never overwritten, and B's export never overwrites A's file", () => {
    on("a");
    hold(game("lantern-test"));
    hold(game("only-a"));
    exportGames(emptySummary(), A, false);
    const aFile = read(knowFile("lantern-test"));
    const onlyA = read(knowFile("only-a"));

    on("b");
    hold(game("lantern-test", { title: "B's own lanterns" }));
    const mine = read(gameFile("lantern-test"));
    const done = importOn(B);
    expect(done.created).toBe(1); // only-a
    expect(done.problems).toEqual([`The Lantern Test is held here as this device's own: not overwritten by ${A.id}'s copy`]);
    expect(read(gameFile("lantern-test"))).toBe(mine);

    const s = emptySummary();
    exportGames(s, B, false);
    expect(gameSlugs()).toEqual(["lantern-test", "only-a"]);
    expect(s.written).toEqual([]); // only-a is read-only here: its owner exports it
    expect(s.refused).toEqual([{ id: "lantern-test", reason: `B's own lanterns belongs to another device (${A.id}); its know-how is read-only here` }]);
    expect(read(knowFile("lantern-test"))).toBe(aFile);
    expect(read(knowFile("only-a"))).toBe(onlyA);
  });

  it("carries the look: ornaments and samples as MediaRefs, tuned HUDs and picks as held; B imports it read-only", () => {
    const hud = { id: "hud-ledger", name: "Ledger", origin: "stand-in", idea: "A harbour ledger.", fonts: { display: "cinzel", text: "baskerville" }, scale: { subtitle: 3.4, speaker: 2.2, choice: 3 }, colors: { subtitle: "#2b1d0e", speaker: "#8a5a12", panel: "#e9dcc0e6", choice: "#3a2a14f0", choiceText: "#f1e3c2", accent: "#c8922e" }, panel: { shape: "box", position: "bottom", width: 0.62 }, choices: { shape: "plate", layout: "stack" } } as const;
    const look = {
      hud: [{ ...hud, ornaments: { corner: { blobSha: sha("corner"), prompt: "a brass corner", at: "2026-11-22T10:00:00.000Z" } } }, { ...hud, id: "hud-ledger-tuned", name: "Ledger · tuned", origin: "owner" as const, parent: "hud-ledger", scale: { ...hud.scale, subtitle: 4 } }],
      art: [{ id: "art-own", name: "Lanterns", origin: "agent" as const, look: "ink and gouache", sampleScreenId: "s-1", sampleSha: sha(PICTURE) }, { id: "art-oil", name: "Oil", origin: "stand-in" as const, look: "Oil on canvas." }],
      pickedHud: "hud-ledger-tuned",
      pickedArt: "art-own",
    };
    on("a");
    hold(game("lantern-test", { look }));
    exportGames(emptySummary(), A, false);
    const text = read(knowFile("lantern-test"));
    expect(text).not.toMatch(/blobSha|sampleSha/);
    const rec = (parseKnowhowGame(JSON.parse(text)) as { value: KnowhowGame }).value;
    expect(rec.look?.hud?.[0]?.ornaments?.corner?.media).toEqual({ kind: "image", hash: sha("corner"), at: `blobs/${sha("corner").slice(0, 2)}/${sha("corner").slice(2)}` });
    expect(rec.look?.art?.[0]?.sample?.hash).toBe(sha(PICTURE));
    expect(rec.look).toMatchObject({ pickedHud: "hud-ledger-tuned", pickedArt: "art-own", hud: [{ id: "hud-ledger", origin: "stand-in" }, { id: "hud-ledger-tuned", origin: "owner", parent: "hud-ledger" }] });
    expect(rec.look?.art?.map((a) => a.origin)).toEqual(["agent", "stand-in"]);

    on("b");
    expect(importOn(B).created).toBe(1);
    const held = (parseGame(JSON.parse(read(gameFile("lantern-test")))) as { value: Game }).value;
    expect(held.readOnly?.owner).toBe(A.id);
    expect(held.look).toEqual(game("lantern-test", { look }).look);
  });

  it("carries portraits and tracks as MediaRefs, and B's copy equals the original", () => {
    const at = "2026-12-08T10:00:00.000Z";
    const held = game("lantern-test");
    const over: Partial<Game> = {
      roles: held.roles.map((r) => ({ ...r, voiceId: "dry-voice-1", voiceDry: true as const, portraits: [{ pose: "neutral" as const, blobSha: sha("pip neutral"), at }, { pose: "glad" as const, blobSha: sha("pip glad"), at, dry: true as const }] })),
      tracks: [
        { id: "yard-night", name: "Yard, night", kind: "music", blobSha: sha("yard theme"), seconds: 92.5, loopFrom: 4, loopTo: 88, gainDb: -3, takeId: "take-9" },
        { id: "latch", name: "Latch", kind: "sfx", blobSha: sha("latch"), seconds: 0.6 },
      ],
      screens: held.screens.map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, pose: "glad" as const, takes: l.takes.map((t) => ({ ...t, textHash: "0123456789abcd", dry: true as const })) })) })),
    };
    on("a");
    hold(game("lantern-test", over));
    exportGames(emptySummary(), A, false);
    const text = read(knowFile("lantern-test"));
    expect(text).not.toMatch(/blobSha|sheetSha/);
    const rec = (parseKnowhowGame(JSON.parse(text)) as { value: KnowhowGame }).value;
    expect(rec.roles[0]?.portraits?.map((p) => [p.pose, p.media.kind, p.media.hash])).toEqual([["neutral", "image", sha("pip neutral")], ["glad", "image", sha("pip glad")]]);
    expect(rec.tracks?.map((t) => [t.id, t.media.kind, t.media.hash])).toEqual([["yard-night", "audio", sha("yard theme")], ["latch", "audio", sha("latch")]]);

    on("b");
    expect(importOn(B)).toMatchObject({ created: 1, problems: [] });
    const { readOnly, ...rest } = (parseGame(JSON.parse(read(gameFile("lantern-test")))) as { value: Game }).value;
    expect(readOnly?.owner).toBe(A.id);
    expect(rest).toEqual(game("lantern-test", over));
  });

  it("refuses a know-how game whose MediaRef carries a machine path, and imports nothing from it", () => {
    on("a");
    hold(game("lantern-test"));
    exportGames(emptySummary(), A, false);
    const rec = JSON.parse(read(knowFile("lantern-test"))) as { roles: { sheet: { at: string } }[] };
    const first = rec.roles[0];
    if (first === undefined) throw new Error("no role");
    first.sheet.at = "/srv/blobs/x.png";
    writeFileSync(knowFile("lantern-test"), JSON.stringify(rec));
    on("b");
    const done = importOn(B);
    expect(done.created).toBe(0);
    expect(done.problems[0]).toMatch(/^lantern-test\.json is not a know-how game: knowhow game: roles\.0\.sheet\.at/);
    expect(existsSync(gameFile("lantern-test"))).toBe(false);
  });
});
