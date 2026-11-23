// THE LOOK'S DRAWS (spark games S3 WP-L3) - an art style's sample and a HUD's ornaments on the game-art receipt path,
// over a temp kernel and a temp GAMES_STORE_DIR through the real store and the room's Server Actions (the session
// stubbed). Each ask's receipt (units, price, words); a dry confirm lands the stand-in sha on the art style or the HUD
// and never on the screen; a game with no look of its own writes the room's stand-ins down with the landing; a
// read-only game is refused; live is refused under GRAVITONE_DRY_ONLY; a sample whose art style is dropped while its
// job runs ends `gone` with the game untouched. No vendor, no seat: DRY draws stand-ins.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-game-look-draw-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

const who = vi.hoisted(() => ({ current: { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 } as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game } from "@gt/domain/game";
import type { ArtStyle, GameLook, HudStyle } from "@gt/domain/gameLook";
import { saveTweakIn } from "@gt/domain/gameLookActs";
import { parseKnowhowGame } from "@gt/domain/knowhow.game.schema";
import { blobStore } from "@gt/kernel/blob";
import { closeProcessKernel, processKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";

import { askArtSampleAction, askOrnamentsAction, confirmAskAction } from "../../app/(studio)/games/[slug]/_actions/asks.ts";
import { LIVE_REFUSED } from "../../app/(studio)/games/[slug]/_actions/inputs.ts";
import { roomLive } from "../../app/(studio)/games/[slug]/_live/read.ts";
import { FIXTURE_LOOKS } from "../../app/(studio)/games/_port/fixtureLook.ts";
import { samplePrompt } from "../../lib/games/draw.ts";
import { askLook, confirmAsk } from "../../lib/games/jobs.ts";
import { mutateGame, readGame } from "../../lib/games/store.ts";
import { knowhowGameOf } from "../../lib/knowhow/games.ts";
import { blobRootOf } from "../../lib/kernelProcess.ts";
import { driveArt } from "../../lib/producers/gameArt.ts";
import { standIdea } from "../../lib/producers/scoutIdeaActs.ts";

const AT = "2026-11-22T10:00:00.000Z";
const SHA = (c: string): string => c.repeat(64);
/** The plate and the sheet a sample is drawn against: real blobs in the temp store (put in beforeAll). */
let PLATE = "";
let SHEET = "";
const MARA = "Mara Venn, 34, auburn bob, freckles, a green wool coat";
const HUD: HudStyle = {
  id: "hud-ledger",
  name: "Brass ledger",
  origin: "agent",
  idea: "Subtitles entered in a harbour-master's ledger.",
  fonts: { display: "cinzel", text: "baskerville" },
  scale: { subtitle: 3.4, speaker: 2.2, choice: 3 },
  colors: { subtitle: "#2b1d0e", speaker: "#8a5a12", panel: "#e9dcc0e6", choice: "#3a2a14f0", choiceText: "#f1e3c2", accent: "#c8922e" },
  panel: { shape: "box", position: "bottom", width: 0.62 },
  choices: { shape: "plate", layout: "stack" },
};
const WOODCUT: ArtStyle = { id: "art-woodcut", name: "Woodcut broadside", origin: "agent", look: "Black-and-white woodcut, heavy carved line, one spot colour of oxblood" };
const LOOK: GameLook = { hud: [HUD, { ...HUD, id: "hud-ledger-tuned", name: "Brass ledger · tuned", origin: "owner", parent: "hud-ledger" }], art: [WOODCUT] };

function game(slug: string, extra: Partial<Game> = {}): Game {
  const variants = [{ id: "v1", blobSha: SHA("a"), prompt: "p", refs: ["plate:dock"], at: AT }];
  return {
    slug,
    title: "The Ferry House",
    concepts: [{ id: "c-1", title: "The Ferry House", premise: "A storm strands strangers.", look: "hand-painted gouache, teal and rust", roles: [{ name: "Mara", card: MARA }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [{ id: "mara", name: "Mara", card: MARA, sheetSha: SHEET }],
    locations: [{ id: "dock", name: "Dock", card: "A wet dock at night", plateSha: PLATE }],
    screens: [
      { id: "s-1", title: "Dock", happens: "Mara waits for the ferry.", locationId: "dock", roleIds: ["mara"], lines: [], choices: [{ id: "c-1", label: "Go", to: "s-2" }], image: { variants, picked: "v1" } },
      { id: "s-2", title: "End", happens: "Dawn.", locationId: "dock", roleIds: [], lines: [], choices: [], ending: { kind: "good", name: "Dawn" } },
    ],
    look: LOOK,
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
}

function seed(g: Game): void {
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

let store: Store;
/** The receipt the first sample landed under. */
let firstSample = "";
const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const value = <T>(r: { ok: true; value: T } | { ok: false; error: { error: string } }): T => {
  if (!r.ok) throw new Error(r.error.error);
  return r.value;
};
const refusal = (r: { ok: boolean; error?: { error: string; code: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);

/** Confirm a receipt dry and drive its one job to the end, as the worker's seat.text lane would. */
async function landDry(receiptId: string): Promise<string> {
  const c = must(confirmAsk(receiptId, "dry", { store, dryOnly: true }));
  if (c.kind !== "launched") throw new Error("stale");
  expect(c.jobIds).toHaveLength(1);
  const jobId = c.jobIds[0] as string;
  const report = must(await driveArt(store, jobId, { dryOnly: true }));
  expect(report.outcome, report.reason ?? report.job?.error?.message).toBe("done");
  return jobId;
}

/** A finished job's step outputs, by step name. */
function outputsOf(jobId: string): Record<string, Record<string, unknown>> {
  const rows = must(store.read((r) => r.all("SELECT step, output FROM job_outputs WHERE job_id = ?", jobId)));
  return Object.fromEntries(rows.map((row) => [String(row["step"]), JSON.parse(String(row["output"])) as Record<string, unknown>]));
}

beforeAll(async () => {
  mkdirSync(path.join(ROOT, "games"), { recursive: true });
  store = must(processKernel(path.join(ROOT, "kernel.sqlite"))).store;
  const blobs = blobStore(blobRootOf(store));
  PLATE = must(await blobs.put(new Uint8Array(standIdea(1)), "image/png")).sha256;
  SHEET = must(await blobs.put(new Uint8Array(standIdea(2)), "image/png")).sha256;
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("an art style's sample", () => {
  it("prices 1 sample in the style on the Codex seat at $0; the room's action asks the same", async () => {
    seed(game("ferry"));
    const ask = must(askLook("ferry", { kind: "sample", artId: "art-woodcut" }, { store }));
    expect(ask).toMatchObject({ producer: "game-art", units: 1, usd: 0, what: "1 sample in Woodcut broadside on the Codex seat" });
    const viaRoom = value(await askArtSampleAction({ slug: "ferry", artId: "art-woodcut" }));
    expect(viaRoom.receiptId).toBe(ask.receiptId);
  });

  it("is drawn in the style's words first, the screen's cards and references kept, without their medium", () => {
    const g = game("ferry");
    const p = must(samplePrompt(g, g.screens[0] as Game["screens"][number], WOODCUT.look));
    expect(p.startsWith(`The look: ${WOODCUT.look}.`)).toBe(true);
    expect(p).toContain(MARA);
    expect(p).toContain("Image 1 is Dock. Image 2 is a reference sheet of Mara.");
    expect(p).toContain("not in the medium or palette of image 1");
    expect(p).not.toContain("gouache");
  });

  it("confirmed dry, lands the stand-in on the art style marked dry, and never on the screen", async () => {
    const before = await readGame("ferry");
    const ask = must(askLook("ferry", { kind: "sample", artId: "art-woodcut" }, { store }));
    firstSample = ask.receiptId;
    const jobId = await landDry(ask.receiptId);
    const after = await readGame("ferry");
    const art = after.look?.art?.find((a) => a.id === "art-woodcut");
    expect(art).toMatchObject({ sampleScreenId: "s-1", sampleDry: true });
    expect(art?.sampleSha).toMatch(/^[a-f0-9]{64}$/);
    expect(after.screens).toEqual(before.screens);
    expect(art?.sampleSha).not.toBe(SHA("a"));
    // The room maps the job to the art style, not to the screen (whose own ask stays free).
    const job = roomLive(after, "real").jobs.find((j) => j.jobId === jobId);
    expect(job).toMatchObject({ samples: ["art-woodcut"], ornaments: [], screens: [] });
    // A landed sample exports in the know-how projection as a MediaRef, its stand-in mark kept.
    const k = must(parseKnowhowGame(JSON.parse(JSON.stringify(knowhowGameOf(after, "dev:test", "test")))));
    const kArt = k.look?.art?.find((a) => a.id === "art-woodcut");
    expect(kArt?.sample).toEqual({ kind: "image", hash: art?.sampleSha, at: `blobs/${art?.sampleSha?.slice(0, 2)}/${art?.sampleSha?.slice(2)}` });
    expect(kArt?.sampleDry).toBe(true);
  });

  it("a redraw is a new receipt once a sample has landed (the held sample is part of what is priced)", async () => {
    const ask = must(askLook("ferry", { kind: "sample", artId: "art-woodcut" }, { store }));
    expect(ask.receiptId).not.toBe(firstSample);
    const c = must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }));
    expect(c.kind).toBe("launched");
  });

  it("an art style dropped while its job runs: the draw is kept in the store, the game is not written, the job ends done and says gone", async () => {
    seed(game("ferry-drop"));
    const ask = must(askLook("ferry-drop", { kind: "sample", artId: "art-woodcut" }, { store }));
    // Confirmed live with a FAKE seat (no vendor, no turn): a dry job never calls the draw engine, and the drop has to
    // land between the draw and its landing.
    const c = must(confirmAsk(ask.receiptId, "live", { store, dryOnly: false }));
    if (c.kind !== "launched") throw new Error("stale");
    const jobId = c.jobIds[0] as string;
    // The style goes away after the draw and before the landing: the draw engine is the moment between them.
    const report = must(
      await driveArt(store, jobId, {
        dryOnly: false,
        engines: {
          draw: async () => {
            must(await mutateGame("ferry-drop", (g) => ({ ok: true, value: { ...g, look: { ...g.look, art: [] } } })));
            return { png: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]) };
          },
        },
      }),
    );
    expect(report.outcome, report.reason ?? report.job?.error?.message).toBe("done");
    const after = await readGame("ferry-drop");
    expect(after.look?.art).toEqual([]);
    expect(after.screens).toEqual(game("ferry-drop").screens);
    const step = Object.entries(outputsOf(jobId)).find(([k]) => k.startsWith("sample:"))?.[1];
    expect(step?.["gone"]).toBe("ferry-drop no longer holds the art style art-woodcut");
    const sha = step?.["sha"];
    expect(typeof sha).toBe("string");
    const held = await blobStore(blobRootOf(store)).read({ sha256: sha as string, bytes: 0, mime: "image/png" });
    expect(held.ok).toBe(true);
  });

  it("a game with no look of its own: the stand-in the room shows is priced, and the landing writes the stand-ins down", async () => {
    const { look: _l, ...bare } = game("lantern-quarter");
    seed(bare);
    const ask = value(await askArtSampleAction({ slug: "lantern-quarter", artId: "art-woodcut-broadside" }));
    expect(ask).toMatchObject({ units: 1, usd: 0, what: "1 sample in Woodcut broadside on the Codex seat" });
    await landDry(ask.receiptId);
    const after = await readGame("lantern-quarter");
    expect(after.look?.art?.map((a) => a.id)).toEqual(["art-own", ...(FIXTURE_LOOKS["lantern-quarter"]?.art ?? []).map((a) => a.id)]);
    expect(after.look?.art?.find((a) => a.id === "art-woodcut-broadside")).toMatchObject({ origin: "stand-in", sampleScreenId: "s-1", sampleDry: true });
    expect(after.look?.hud?.map((h) => h.origin)).toEqual(["stand-in", "stand-in", "stand-in"]);
  });
});

describe("a HUD's ornaments", () => {
  it("prices 3 ornaments on the Codex seat at $0, drawn in the colours by role, never the HUD's name or idea", async () => {
    seed(game("orn"));
    const ask = value(await askOrnamentsAction({ slug: "orn", hudId: "hud-ledger" }));
    expect(ask).toMatchObject({ producer: "game-art", units: 3, usd: 0, what: "3 ornaments for Brass ledger (corner, frame, button plate) on the Codex seat" });
    const jobId = await landDry(ask.receiptId);
    const h = (await readGame("orn")).look?.hud?.find((x) => x.id === "hud-ledger");
    for (const slot of ["corner", "frame", "buttonPlate"] as const) {
      const o = h?.ornaments?.[slot];
      expect(o?.dry).toBe(true);
      expect(o?.blobSha).toMatch(/^[a-f0-9]{64}$/);
      expect(o?.prompt.startsWith("The look: hand-painted gouache, teal and rust.")).toBe(true);
      expect(o?.prompt).toContain("#c8922e");
      expect(o?.prompt).toContain("#e9dcc0");
      expect(o?.prompt).not.toMatch(/ledger|harbour/i);
      expect(o?.prompt).toContain("No text, no letters");
    }
    expect(roomLive(await readGame("orn"), "real").jobs.find((j) => j.jobId === jobId)).toMatchObject({ ornaments: ["hud-ledger"], samples: [] });
  });

  it("a tuned HUD holds its own ornaments; the proposal's stay; a kept tweak never replaces drawn ornaments", async () => {
    const ask = must(askLook("orn", { kind: "ornaments", hudId: "hud-ledger-tuned" }, { store }));
    await landDry(ask.receiptId);
    const g = await readGame("orn");
    const [proposal, tuned] = g.look?.hud ?? [];
    expect(tuned?.ornaments?.corner?.blobSha).toBeDefined();
    expect(proposal?.ornaments?.corner?.blobSha).toBeDefined();
    const forged = { ...(tuned as HudStyle), ornaments: { corner: { blobSha: SHA("9"), prompt: "forged", at: AT } } };
    const kept = must(saveTweakIn(g, g.look ?? {}, "hud-ledger-tuned", forged));
    expect(kept.game.look?.hud?.[1]?.ornaments).toEqual(tuned?.ornaments);
  });

  it("the picked art style's look is the one ornaments are drawn in", async () => {
    seed(game("orn-picked", { look: { ...LOOK, pickedArt: "art-woodcut" } }));
    const ask = must(askLook("orn-picked", { kind: "ornaments", hudId: "hud-ledger" }, { store }));
    await landDry(ask.receiptId);
    const o = (await readGame("orn-picked")).look?.hud?.[0]?.ornaments?.frame;
    expect(o?.prompt.startsWith(`The look: ${WOODCUT.look}.`)).toBe(true);
  });
});

describe("refusals", () => {
  it("a read-only game prices nothing, sample or ornaments, in the store's words", async () => {
    seed(game("foreign", { readOnly: { owner: "dev-abc", at: AT } }));
    expect(refusal(await askArtSampleAction({ slug: "foreign", artId: "art-woodcut" }))).toBe("refused: foreign is read-only here: the device dev-abc owns it");
    expect(refusal(await askOrnamentsAction({ slug: "foreign", hudId: "hud-ledger" }))).toBe("refused: foreign is read-only here: the device dev-abc owns it");
  });

  it("live is refused under GRAVITONE_DRY_ONLY, at the action and at the kernel's arm", async () => {
    seed(game("live"));
    const ask = value(await askArtSampleAction({ slug: "live", artId: "art-woodcut" }));
    const was = process.env["GRAVITONE_DRY_ONLY"];
    process.env["GRAVITONE_DRY_ONLY"] = "1";
    try {
      expect(refusal(await confirmAskAction({ receiptId: ask.receiptId, mode: "live" }))).toBe(`refused: ${LIVE_REFUSED}`);
    } finally {
      if (was === undefined) delete process.env["GRAVITONE_DRY_ONLY"];
      else process.env["GRAVITONE_DRY_ONLY"] = was;
    }
    const orn = must(askLook("live", { kind: "ornaments", hudId: "hud-ledger" }, { store }));
    const r = confirmAsk(orn.receiptId, "live", { store, dryOnly: true });
    expect(r.ok ? "armed" : r.error.code).toBe("refused");
  });

  it("an art style or HUD the look does not hold is not priced", () => {
    const said = (r: { ok: true } | { ok: false; error: { code: string; message: string } }): string => (r.ok ? "priced" : `${r.error.code}: ${r.error.message}`);
    expect(said(askLook("ferry", { kind: "sample", artId: "art-nope" }, { store }))).toBe("not-found: ferry has no art style art-nope");
    expect(said(askLook("ferry", { kind: "ornaments", hudId: "hud-nope" }, { store }))).toBe("not-found: ferry has no HUD style hud-nope");
  });
});
