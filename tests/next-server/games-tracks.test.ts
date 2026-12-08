// A GAME'S TRACKS (spark game-engine WP-C): a kept take copied out of a temp sound store into a temp blob store and named in
// game.json; a take that is not kept refused by name; a track still played refused with every place that plays it; the
// Server Actions with the session stubbed, refusing an agent. The takes' bytes are
// stand-ins: nothing is decoded and nothing was heard. Nothing opens foundry-out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-tracks-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});
const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const AGENT = { kind: "cli-token", uid: "token:t-1", tokenId: "t-1", name: "game-agent", scope: "act" };
const who = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game, Screen } from "@gt/domain/game";
import { blobStore } from "@gt/kernel/blob";

import { addTrackAction, dropTrackAction } from "../../app/(studio)/games/[slug]/_actions/tracks.ts";
import { readGame } from "../../lib/games/store.ts";
import { addTrack, dropTrack } from "../../lib/games/tracks.ts";
import { closeKernel } from "../../lib/kernelStore.ts";
import { withStore } from "../../lib/sound/store.ts";
import { createTakeTx, patchTakeTx } from "../../lib/sound/takes.ts";
import type { SoundTake } from "../../lib/sound/types.ts";

const AT = "2026-12-08T10:00:00.000Z";
const BYTES = new TextEncoder().encode("the tide, twelve seconds of it");
const screen = (id: string, extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: [], lines: [], choices: [], ...extra });

function seed(extra: Partial<Game> = {}): void {
  const g: Game = {
    slug: "ferry",
    title: "Ferry",
    concepts: [],
    start: "s-1",
    flags: [],
    roles: [],
    locations: [{ id: "dock", name: "Dock", card: "Wet." }],
    screens: [screen("s-1", { ending: { kind: "good", name: "Dawn" } })],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

/** A take filed as the desk files one, judged unless `verdict` is left out. */
function take(title: string, verdict?: SoundTake["verdict"], meta: Partial<SoundTake> = {}): Promise<SoundTake> {
  return withStore(async (tx) => {
    const { take: t } = await createTakeTx(tx, { kind: "music", title, provider: "local", op: "manual", origin: "import", prompt: "a tide", durationS: 12, ...meta }, { bytes: BYTES, mime: "audio/mpeg", name: "tide.mp3" });
    return verdict === undefined ? t : patchTakeTx(tx, t.id, { verdict });
  });
}

const said = (r: { ok: boolean; error?: { code: string; message: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.message ?? ""}`);
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);

beforeEach(() => {
  who.current = OWNER;
  rmSync(path.join(ROOT, "sound"), { recursive: true, force: true });
  seed();
});
afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("addTrack", () => {
  it("copies a kept take's bytes into the blob store and names them in the game", async () => {
    const t = await take("Low tide", "kept");
    const r = await addTrack("ferry", { takeId: t.id, kind: "music", name: "Low Tide!", loopFrom: 2, loopTo: 11.5, gainDb: -3 });
    if (!r.ok) throw r.error;
    const [track] = (await readGame("ferry")).tracks ?? [];
    expect(track).toEqual({ id: "low-tide", name: "Low Tide!", kind: "music", blobSha: expect.stringMatching(/^[0-9a-f]{64}$/), seconds: 12, loopFrom: 2, loopTo: 11.5, gainDb: -3, takeId: t.id });
    expect(r.value.id).toBe("low-tide");
    // The copy stands by itself: the take's own file may go.
    rmSync(path.join(ROOT, "sound"), { recursive: true, force: true });
    const at = blobStore(path.join(ROOT, "blobs")).pathOf({ sha256: track?.blobSha ?? "", bytes: 0, mime: "audio/mpeg" });
    if (!at.ok) throw at.error;
    expect(new Uint8Array(readFileSync(at.value))).toEqual(BYTES);
  });

  it("refuses a take that is not kept, by name, and one the desk does not hold", async () => {
    const unjudged = await take("Fog");
    const rejected = await take("Squeak", "rejected");
    const archived = await take("Old", "kept");
    await withStore((tx) => patchTakeTx(tx, archived.id, { archivedAt: AT }));
    const add = async (takeId: string): Promise<string> => said(await addTrack("ferry", { takeId, kind: "music", name: "x" }));
    expect(await add(unjudged.id)).toBe(`refused: \`Fog\` (${unjudged.id}) is unjudged; a game carries kept takes only`);
    expect(await add(rejected.id)).toBe(`refused: \`Squeak\` (${rejected.id}) is rejected; a game carries kept takes only`);
    expect(await add(archived.id)).toBe(`refused: \`Old\` (${archived.id}) is archived; a game carries kept takes only`);
    expect(await add("st-0000000000")).toBe("not-found: no take st-0000000000");
    expect((await readGame("ferry")).tracks).toBeUndefined();
  });

  it("two tracks added at once both land, under ids of their own; the same take again is a conflict", async () => {
    const [a, b, c] = [await take("A", "kept"), await take("B", "kept"), await take("C", "kept")];
    const rs = await Promise.all([a, b].map((t) => addTrack("ferry", { takeId: t.id, kind: "music", name: "Tide" })));
    expect(rs.map((r) => r.ok)).toEqual([true, true]);
    // A track called by the word for silence could never be asked for.
    await addTrack("ferry", { takeId: c.id, kind: "sfx", name: "None" });
    expect((await readGame("ferry")).tracks?.map((t) => t.id).sort()).toEqual(["tide", "tide-2", "track"]);
    expect(said(await addTrack("ferry", { takeId: c.id, kind: "sfx", name: "Again" }))).toBe(`conflict: ferry already carries ${c.id} as the sfx track track`);
  });

  it("refuses a loop outside the take, and any loop on an effect", async () => {
    const t = await take("Tide", "kept");
    expect(said(await addTrack("ferry", { takeId: t.id, kind: "music", name: "x", loopFrom: 5, loopTo: 5 }))).toBe("invalid: a loop from 5 s to 5 s does not fit a take of 12 s");
    expect(said(await addTrack("ferry", { takeId: t.id, kind: "music", name: "x", loopTo: 13 }))).toBe("invalid: a loop from 0 s to 13 s does not fit a take of 12 s");
    expect(said(await addTrack("ferry", { takeId: t.id, kind: "sfx", name: "x", loopFrom: 1 }))).toMatch(/^invalid: an effect plays once/);
  });
});

describe("dropTrack", () => {
  const TIDE = { id: "tide", name: "Tide", kind: "music", blobSha: "a".repeat(64), seconds: 12 } as const;
  const BELL = { ...TIDE, id: "bell", kind: "sfx" } as const;

  it("refuses a track still played, and lists every place: locations, screens, lines, a proposal still open", async () => {
    const asks = screen("s-9", { staging: { music: "tide" } });
    seed({
      tracks: [TIDE, BELL],
      locations: [{ id: "dock", name: "Dock", card: "Wet.", music: "tide" }],
      screens: [screen("s-1", { staging: { music: "tide", sfx: "bell" }, lines: [{ id: "l1", roleId: "narrator", text: "Ring.", takes: [], sfx: "bell" }] })],
      proposals: [{ id: "bp-1", from: "s-1", options: [[screen("s-8")], [asks], [screen("s-7")]] }, { id: "bp-2", from: "s-1", options: [[asks], [screen("s-8")], [screen("s-7")]], kept: [1] }],
    });
    expect(said(await dropTrack("ferry", "tide"))).toBe("refused: tide is still played by location dock, s-1 music, bp-1 option 2 s-9 music");
    expect(said(await dropTrack("ferry", "bell"))).toBe("refused: bell is still played by s-1 sfx, s-1/l1");
    expect((await readGame("ferry")).tracks).toHaveLength(2);
  });

  it("drops one nothing plays; the last one takes the key with it", async () => {
    seed({ tracks: [TIDE] });
    expect(said(await dropTrack("ferry", "bell"))).toBe("not-found: ferry has no track bell");
    expect(said(await dropTrack("ferry", "tide"))).toBe("accepted");
    expect("tracks" in (await readGame("ferry"))).toBe(false);
  });
});

describe("the owner's acts", () => {
  it("add and drop through the action, against the stamp the room read", async () => {
    const t = await take("Tide", "kept");
    const added = await addTrackAction({ slug: "ferry", takeId: t.id, kind: "music", name: "Tide", expectUpdatedAt: AT });
    if (!added.ok) throw new Error(added.error.error);
    expect(added.value.id).toBe("tide");
    expect(wire(await dropTrackAction({ slug: "ferry", trackId: "tide", expectUpdatedAt: AT }))).toMatch(/^conflict: ferry changed at /);
    expect(wire(await dropTrackAction({ slug: "ferry", trackId: "tide", expectUpdatedAt: added.value.updatedAt }))).toBe("accepted");
  });

  it("refuse an agent, and a game another device owns", async () => {
    const t = await take("Tide", "kept");
    who.current = AGENT;
    const refused = "refused: a game's tracks are added and dropped by its owner, never by an agent";
    expect(wire(await addTrackAction({ slug: "ferry", takeId: t.id, kind: "music", name: "Tide" }))).toBe(refused);
    expect(wire(await dropTrackAction({ slug: "ferry", trackId: "tide" }))).toBe(refused);
    who.current = OWNER;
    seed({ readOnly: { owner: "dev-abc", at: AT } });
    expect(wire(await addTrackAction({ slug: "ferry", takeId: t.id, kind: "music", name: "Tide" }))).toBe("refused: ferry is read-only here: the device dev-abc owns it");
  });
});
