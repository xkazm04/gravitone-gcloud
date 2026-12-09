// THE PRODUCTION ROOM'S ACTS (spark games S2 WP6a): the Server Actions under app/(studio)/games/[slug]/_actions over a
// temp games root and a temp kernel, with the session stubbed - the owner's acts round-trip through the store with
// findings; a receipt is priced first and confirmed DRY (a live confirm is refused under GRAVITONE_DRY_ONLY=1 before
// the store is asked); an act-scope token reaching an action acts as the agent and every confirm refuses it in the
// store's own words; a read-only game refuses every act in the store's own words; the room's live read maps the jobs a
// confirm launched onto the lines they voice. Nothing reaches a vendor (a dry job speaks silence); nothing opens
// foundry-out.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-room-acts-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

type Who = { kind: "firebase"; uid: string; authTime: number; exp: number } | { kind: "cli-token"; uid: string; tokenId: string; name: string; scope: "act" };
const OWNER: Who = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const AGENT: Who = { kind: "cli-token", uid: "token:t-1", tokenId: "t-1", name: "game-agent", scope: "act" };
const who = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game, Line, Screen } from "@gt/domain/game";
import { closeProcessKernel } from "@gt/kernel/process";

import { dropBranchAction, editLineAction, keepBranchAction, pickVariantAction, sayAction, setActiveTakeAction } from "../../app/(studio)/games/[slug]/_actions/acts.ts";
import { askArtAction, askLineAction, askUncoveredAction, confirmAskAction, pickVoiceAction } from "../../app/(studio)/games/[slug]/_actions/asks.ts";
import { recordSlateAction } from "../../app/(studio)/games/[slug]/_actions/cast.ts";
import { LIVE_REFUSED } from "../../app/(studio)/games/[slug]/_actions/inputs.ts";
import { roomLive } from "../../app/(studio)/games/[slug]/_live/read.ts";
import { requestGameVoiceRound } from "../../lib/games/cast.ts";
import { gameThread } from "../../lib/games/relay.ts";
import { readGame } from "../../lib/games/store.ts";
import { kernel } from "../../lib/kernelStore.ts";
import { billedChars, driveLines } from "../../lib/producers/gameLines.ts";

const AT = "2026-11-22T10:00:00.000Z";
const SHA = (c: string): string => c.repeat(64);
const VOICE = "MaraVoice0123456789x";
const AUDITION = "The lamps are out on Gantry Row, and the inspector's boots are on the stair. Hand me the letter and say nothing.";

const line = (id: string, roleId: string, text: string, extra: Partial<Line> = {}): Line => ({ id, roleId, text, takes: [], ...extra });
const screen = (id: string, choices: Screen["choices"], extra: Partial<Screen> = {}): Screen => ({ id, title: `Screen ${id}`, happens: `On ${id}.`, locationId: "dock", roleIds: ["mara"], lines: [], choices, ...extra });

function game(slug: string, extra: Partial<Game> = {}): Game {
  return {
    slug,
    title: "The Ferry House",
    concepts: [{ id: "c-1", title: "The Ferry House", premise: "A storm strands strangers.", look: "gouache", roles: [{ name: "Mara", card: "Mara Venn, 34" }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [
      { id: "mara", name: "Mara", card: "Mara Venn, 34, oilskin coat", voiceId: VOICE, sheetSha: SHA("f") },
      { id: "tom", name: "Tom", card: "Tom Ash, 51, the ferryman" },
    ],
    locations: [{ id: "dock", name: "Dock", card: "A wet dock at night", plateSha: SHA("e") }],
    screens: [
      screen("s-1", [{ id: "c-1", label: "Go in", to: "s-2" }], {
        lines: [line("l-1", "mara", "Then we wait.", { direction: "whispering", takes: [{ id: "t1", blobSha: SHA("b"), voiceId: VOICE, chars: billedChars({ text: "Then we wait.", direction: "whispering" }), at: AT }, { id: "t2", blobSha: SHA("c"), voiceId: VOICE, chars: 4, at: AT }] }), line("l-2", "tom", AUDITION), line("l-3", "mara", "Who keeps a fire for nobody?")],
        image: { variants: [{ id: "v1", blobSha: SHA("a"), prompt: "p", refs: ["plate:dock"], at: AT }, { id: "v2", blobSha: SHA("d"), prompt: "p", refs: ["plate:dock"], at: AT }], picked: "v1" },
      }),
      screen("s-2", [], { ending: { kind: "good", name: "Dawn" }, lines: [line("l-1", "mara", "Who keeps a fire for nobody?")] }),
    ],
    proposals: [
      { id: "bp-1", from: "s-2", options: [[screen("s-2", [{ id: "c-2", label: "On", to: "s-3" }], { ending: undefined }), screen("s-3", [], { ending: { kind: "bad", name: "Lost" } })], [screen("s-4", [])], [screen("s-5", [])]] },
      { id: "bp-2", from: "s-1", options: [[screen("s-6", [])], [screen("s-7", [])], [screen("s-8", [])]] },
    ],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
}

function seed(g: Game): void {
  const clean = JSON.parse(JSON.stringify(g)) as Game;
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(clean));
}

const value = <T>(r: { ok: true; value: T } | { ok: false; error: { error: string } }): T => {
  if (!r.ok) throw new Error(r.error.error);
  return r.value;
};
const refusal = (r: { ok: boolean; error?: { error: string; code: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);

beforeAll(() => {
  mkdirSync(path.join(ROOT, "games"), { recursive: true });
  who.current = OWNER;
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("the owner's acts", () => {
  it("edit a line, pick a take and a variant, keep and drop a proposal: each lands in game.json with findings", async () => {
    seed(game("ferry"));
    const g0 = await readGame("ferry");
    const e = value(await editLineAction({ slug: "ferry", screenId: "s-1", lineId: "l-1", text: "Then we wait here.", direction: "", expectUpdatedAt: g0.updatedAt }));
    expect(e.findings).toBe(0);
    const g1 = await readGame("ferry");
    expect(g1.screens[0]?.lines[0]).toMatchObject({ text: "Then we wait here.", takes: [{ id: "t1" }, { id: "t2" }] });
    expect(g1.screens[0]?.lines[0]?.direction).toBeUndefined();
    // the takes stay and read stale against the new words
    expect(roomLive(g1, "real").stale).toEqual(["s-1/l-1/t1", "s-1/l-1/t2"]);
    // the edit was made against the game as read: a second edit against the old stamp is a conflict
    expect(refusal(await editLineAction({ slug: "ferry", screenId: "s-1", lineId: "l-1", text: "No.", expectUpdatedAt: g0.updatedAt }))).toMatch(/^conflict: ferry changed at /);

    value(await setActiveTakeAction({ slug: "ferry", screenId: "s-1", lineId: "l-1", takeId: "t1" }));
    value(await pickVariantAction({ slug: "ferry", screenId: "s-1", variantId: "v2" }));
    value(await keepBranchAction({ slug: "ferry", proposalId: "bp-1", kept: [0] }));
    value(await dropBranchAction({ slug: "ferry", proposalId: "bp-2" }));
    const g2 = await readGame("ferry");
    expect(g2.screens[0]?.lines[0]?.active).toBe("t1");
    expect(g2.screens[0]?.image?.picked).toBe("v2");
    expect(g2.screens.map((s) => s.id)).toContain("s-3");
    expect(g2.proposals?.map((p) => [p.id, p.kept])).toEqual([["bp-1", [0]]]);
    expect(refusal(await pickVariantAction({ slug: "ferry", screenId: "s-1", variantId: "v9" }))).toBe("not-found: s-1 has no picture variant v9");
  });

  it("the owner's words go to the relay as a say with the screen in hand", async () => {
    const said = value(await sayAction({ slug: "ferry", text: "three branches from s-2", focus: "s-2" }));
    const k = kernel();
    if (!k.ok) throw k.error;
    const t = gameThread(k.value.store, "ferry");
    expect(t.ok && t.value.says.map((s) => [s.turnId, s.text, s.focus])).toEqual([[said.turnId, "three branches from s-2", "s-2"]]);
    const live = roomLive(await readGame("ferry"), "real");
    expect(live).toMatchObject({ waiting: true, presence: "none", say: { text: "three branches from s-2", focus: "s-2" } });
  });
});

describe("receipts, DRY", () => {
  it("a take is priced first (unpriced, never a guessed figure), confirmed dry, and lands when its job ends", async () => {
    process.env["GRAVITONE_DRY_ONLY"] = "1";
    const ask = value(await askLineAction({ slug: "ferry", screenId: "s-1", lineId: "l-3" }));
    expect(ask).toMatchObject({ producer: "game-lines", usd: null, units: "Who keeps a fire for nobody?".length });
    expect(refusal(await confirmAskAction({ receiptId: ask.receiptId, mode: "live" }))).toBe(`refused: ${LIVE_REFUSED}`);
    const c = value(await confirmAskAction({ receiptId: ask.receiptId, mode: "dry" }));
    if (c.kind !== "launched") throw new Error("stale");
    const before = roomLive(await readGame("ferry"), "real");
    expect(before.jobs.find((j) => j.jobId === c.jobIds[0])).toMatchObject({ producer: "game-lines", state: "queued", dry: true, lines: ["s-1/l-3"] });
    const k = kernel();
    if (!k.ok) throw k.error;
    const report = await driveLines(k.value.store, c.jobIds[0] as string, { dryOnly: true });
    expect(report.ok && report.value.outcome).toBe("done");
    const g = await readGame("ferry");
    expect(g.screens[0]?.lines[2]?.takes).toHaveLength(1);
    expect(roomLive(g, "real").jobs.find((j) => j.jobId === c.jobIds[0])?.state).toBe("done");
  });

  it("pictures and the uncovered batch are priced; the seat bills $0", async () => {
    const art = value(await askArtAction({ slug: "ferry", screenId: "s-1" }));
    expect(art).toMatchObject({ producer: "game-art", usd: 0, units: 1 });
    // The one voiced line holds the dry take made above, which is no recording: the batch still asks for it.
    const batch = value(await askUncoveredAction({ slug: "ferry" }));
    expect(batch.what).toMatch(/^1 line, .*; 1 line skipped: no cast voice for its role$/);
  });

  it("a five-preview round opened before the slate is still read, and still picked in the room", async () => {
    const store = kernel();
    if (!store.ok) throw store.error;
    const ask = { slug: "ferry", roleId: "tom", roundId: "r-old1", mode: "dry", by: "op", actor: { kind: "operator", id: "op" }, dryOnly: true } as const;
    const first = requestGameVoiceRound(store.value.store, ask);
    if (!first.ok || first.value.kind !== "receipt") throw new Error("expected a receipt");
    expect(requestGameVoiceRound(store.value.store, { ...ask, token: first.value.receipt.token })).toMatchObject({ ok: true, value: { kind: "launched", jobId: "job:production-voices:game-ferry:tom:r-old1" } });
    const round = roomLive(await readGame("ferry"), "real").rounds["tom"];
    expect(round).toMatchObject({ state: "queued", dry: true, candidates: [] });
    expect(round?.error).toBeUndefined();
    expect(refusal(await pickVoiceAction({ roundJobId: round?.jobId ?? "", candidateId: "voice-1", heardAt: AT, mode: "live" }))).toBe(`refused: ${LIVE_REFUSED}`);
  });
});

describe("an agent reaching an action", () => {
  it("acts as the agent, and no confirm takes it", async () => {
    who.current = AGENT;
    try {
      const ask = value(await askArtAction({ slug: "ferry", screenId: "s-1" }));
      expect(refusal(await confirmAskAction({ receiptId: ask.receiptId, mode: "dry" }))).toBe("refused: a game's receipt is confirmed by its owner, never by the agent that asked for it");
      const round = roomLive(await readGame("ferry"), "real").rounds["tom"];
      expect(refusal(await pickVoiceAction({ roundJobId: round?.jobId ?? "", candidateId: "voice-1", heardAt: AT, mode: "dry" }))).toBe("refused: voice: only the operator picks a cast voice (agent tried)");
    } finally {
      who.current = OWNER;
    }
  });
});

describe("a read-only game", () => {
  it("refuses every act in the store's own words", async () => {
    seed(game("foreign", { readOnly: { owner: "dev-abc", ownerName: "studio-pc", at: AT } }));
    expect(refusal(await editLineAction({ slug: "foreign", screenId: "s-1", lineId: "l-1", text: "Hello." }))).toBe("refused: foreign is read-only here: the device dev-abc owns it");
    expect(refusal(await pickVariantAction({ slug: "foreign", screenId: "s-1", variantId: "v2" }))).toBe("refused: foreign is read-only here: the device dev-abc owns it");
    expect(refusal(await keepBranchAction({ slug: "foreign", proposalId: "bp-1", kept: [0] }))).toBe("refused: foreign is read-only here: the device dev-abc owns it");
    expect(refusal(await askArtAction({ slug: "foreign", screenId: "s-1" }))).toBe("refused: foreign is read-only here: the device dev-abc owns it");
    expect(refusal(await recordSlateAction({ slug: "foreign", roleId: "tom", slateId: "sl-1", mode: "dry" }))).toBe("refused: foreign is read-only here: the device studio-pc owns it");
  });
});
