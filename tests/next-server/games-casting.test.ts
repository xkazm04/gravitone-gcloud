// CASTING FROM THE ROOM (spark game-engine WP-V2): the Server Actions of app/(studio)/games/[slug]/_actions/cast.ts and the
// read behind the board (lib/games/castRead.ts) over a temp kernel and a temp games root, the session stubbed. The
// narrator goes from a filed slate to a dry voice by the owner's acts alone; an act-scope token is refused at the confirm,
// the mark and the pick; a round with a failed and a waiting candidate among ready ones reads as that; the vendor's full
// slots arrive as its sentence. Where a round is live its vendor is a fake fetch under the real doors. Nothing is reached.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-casting-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});
const who = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { ok } from "@gt/domain/errors";
import { NARRATOR, type Game } from "@gt/domain/game";
import type { LibraryVoice } from "@gt/domain/voiceSlate";
import { runJob } from "@gt/kernel/job-run";
import { closeProcessKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";

import { castingAction, markVoiceAction, pickSlateAction, recordSlateAction } from "../../app/(studio)/games/[slug]/_actions/cast.ts";
import { LIVE_REFUSED } from "../../app/(studio)/games/[slug]/_actions/inputs.ts";
import { roomLive } from "../../app/(studio)/games/[slug]/_live/read.ts";
import { fixtureGames } from "../../app/(studio)/games/_port/fixture.ts";
import { pickGameSlate, proposeGameSlate, requestGameSlate } from "../../lib/games/cast.ts";
import { gameCasting } from "../../lib/games/castRead.ts";
import { readGame } from "../../lib/games/store.ts";
import type { Spawn } from "../../lib/foundry/scout/ingest.ts";
import { kernel } from "../../lib/kernelStore.ts";
import { effectsFor } from "../../lib/producers/extract.ts";
import { productionVoicesProducer } from "../../lib/producers/productionVoices.ts";
import { recordLibraryIn } from "../../lib/producers/voiceSlates.ts";

const OP = { kind: "operator", id: "op" } as const;
const SEAT = { kind: "agent", id: "game-agent" } as const;
const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const TOKEN = { kind: "cli-token", uid: "token:t-1", tokenId: "t-1", name: "game-agent", scope: "act" };
const AT = "2026-12-08T10:00:00.000Z";
const PLAIN = "The lamps are out on Gantry Row, and the inspector's boots are on the stair. Hand me the letter and say nothing.";
const SLOTS = 'voice: 30 of 30 voice slots are used; "Marrow" needs a free one, or a Voice Library voice, which takes none';

const say = (roleId: string) => [PLAIN, "He is still here.", "How kind of him."].map((text, i) => ({ id: `${roleId}${i}`, roleId, text, takes: [] }));
const GAME: Game = {
  slug: "lamps", title: "Lamps", concepts: [], start: "s-1", flags: [],
  roles: [{ id: "marrow", name: "Marrow", card: "An old dock automaton." }],
  locations: [{ id: "docks", name: "Docks", card: "Wet docks." }],
  screens: [{ id: "s-1", title: "Stair", happens: "Boots on the stair.", locationId: "docks", roleIds: ["marrow"], lines: [...say("marrow"), ...say(NARRATOR)], choices: [] }],
  createdAt: AT, updatedAt: AT,
};
const shelf = (voiceId: string, name: string): LibraryVoice => ({ voiceId, name, ownerId: "pub-1", gender: "male", age: "old", accent: "irish", about: `${name}, in his own words.`, noticeDays: 730 });
const lib = (voiceId: string, axis: string) => ({ voiceId, axis, why: "fits" });
const ASK = {
  brief: "Someone who has seen inspectors before.",
  lines: [{ register: "plain", text: PLAIN }, { register: "hushed", text: "[whispers] He is still here." }, { register: "dry", text: "[dryly] How kind of him." }],
  candidates: [lib("VoiceCormac0001", "accent"), lib("VoiceGideon0002", "age"), lib("VoiceMarta00003", "gender"), { description: "An old man with a soft Irish accent, low and slow, gravel under the quiet words.", axis: "weight", why: "the far end" }],
};

const value = <T>(r: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: { readonly error: string } | Error }): T => {
  if (!r.ok) throw r.error instanceof Error ? r.error : new Error(r.error.error);
  return r.value;
};
const refusal = (r: { readonly ok: boolean; readonly error?: { readonly error: string } }): string => r.error?.error ?? "ok";
let store: Store;

/** ffmpeg as a fake: every clip is at -20 LUFS and is written back as it came. */
const ffmpeg: Spawn = async (_bin, args) => {
  if (args.includes("-y")) writeFileSync(args.at(-1) ?? "", readFileSync(args[args.indexOf("-i") + 1] ?? ""));
  return { ok: true, stdout: Buffer.alloc(0), stderr: "[Parsed_ebur128_0] Summary:\n\n  Integrated loudness:\n    I:         -20.0 LUFS\n" };
};
const run = async (jobId: string, dryOnly = true): Promise<void> => void value(await runJob(effectsFor(store, store.location), productionVoicesProducer({ store: () => ok(store), engines: { spawn: ffmpeg, ffmpeg: "ffmpeg", deps: { sleep: async () => undefined } } }), jobId, { dryOnly }));
const propose = (roleId: string) => value(proposeGameSlate(store, { slug: "lamps", roleId, ask: ASK, by: "game-agent", actor: SEAT }));
const none = async (): Promise<never> => { throw new Error("a dry round must not reach the network"); };

beforeAll(() => {
  who.current = OWNER;
  vi.stubGlobal("fetch", none);
  mkdirSync(path.join(ROOT, "games", "lamps"), { recursive: true });
  writeFileSync(path.join(ROOT, "games", "lamps", "game.json"), JSON.stringify(GAME));
  store = value(kernel()).store;
  value(store.tx((t) => recordLibraryIn(t, {}, [shelf("VoiceCormac0001", "Cormac - Dry storyteller"), shelf("VoiceGideon0002", "Gideon"), shelf("VoiceMarta00003", "Marta")], SEAT)));
});
afterAll(() => {
  vi.unstubAllGlobals();
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

const N = { slug: "lamps", roleId: NARRATOR } as const;
const narrator = async () => value(await castingAction(N));

describe("the narrator, from a slate to a voice, dry", () => {
  it("is receipted in characters, recorded, marked and picked by the owner's acts", async () => {
    expect(await narrator()).toEqual({ rounds: [], cast: [] });
    propose(NARRATOR);
    const line = roomLive(await readGame("lamps"), "real").casting[NARRATOR];
    expect(line).toMatchObject({ slateId: "sl-1", voices: 4, ready: 0 });

    const seen = value(await recordSlateAction({ ...N, slateId: "sl-1", mode: "dry" }));
    if (seen.kind !== "receipt") throw new Error(seen.kind);
    expect(seen.bill.characters).toBe(line?.characters);
    expect(seen.bill.candidates.reduce((n, c) => n + c.characters, 0)).toBe(seen.bill.characters);
    expect((await narrator()).rounds[0]?.job).toBeUndefined();
    expect(refusal(await recordSlateAction({ ...N, slateId: "sl-1", mode: "live", token: seen.receipt.token }))).toContain(LIVE_REFUSED);
    const made = value(await recordSlateAction({ ...N, slateId: "sl-1", mode: "dry", token: seen.receipt.token }));
    if (made.kind !== "launched") throw new Error(made.kind);
    await run(made.jobId);

    const round = (await narrator()).rounds[0];
    expect(round?.job).toMatchObject({ state: "done", dry: true });
    expect(round?.candidates.map((c) => [c.state, c.voices.map((v) => v.clips.length)])).toEqual([["ready", [3]], ["ready", [3]], ["ready", [3]], ["ready", [1, 1, 1]]]);

    const before = roomLive(await readGame("lamps"), "real").casting[NARRATOR]?.stamp;
    value(await markVoiceAction({ ...N, slateId: "sl-1", voiceId: "r1-v2", verdict: "keep", words: "drier than the rest" }));
    const after = roomLive(await readGame("lamps"), "real").casting[NARRATOR];
    expect(after?.kept).toBe(1);
    expect(after?.stamp).not.toBe(before);

    expect(refusal(await pickSlateAction({ ...N, slateId: "sl-1", voiceId: "r1-v2" }))).toContain("cast: play this voice's preview before picking it");
    expect(value(await pickSlateAction({ ...N, slateId: "sl-1", voiceId: "r1-v2", heardAt: AT }))).toMatchObject({ kind: "cast" });
    expect((await readGame("lamps")).narrator).toMatchObject({ voiceDry: true, voice: { name: "Gideon", model: "eleven_v4" } });
    expect((await narrator()).cast).toEqual(["r1-v2"]);
  });

  it("takes a designed preview through its create job", async () => {
    const made = value(await pickSlateAction({ ...N, slateId: "sl-1", voiceId: "r1-v4-p2", heardAt: AT }));
    if (made.kind !== "creating") throw new Error(made.kind);
    expect((await narrator()).making).toEqual({ voiceId: "r1-v4-p2", state: "queued" });
    await run(made.jobId);
    expect(await narrator()).toMatchObject({ cast: ["r1-v4-p2"] });
    expect((await narrator()).making).toBeUndefined();
  });

  it("refuses an act-scope token at the confirm, the mark and the pick", async () => {
    propose("marrow");
    who.current = TOKEN;
    try {
      const m = { slug: "lamps", roleId: "marrow", slateId: "sl-1" } as const;
      const seen = value(await recordSlateAction({ ...m, mode: "dry" }));
      if (seen.kind !== "receipt") throw new Error(seen.kind);
      expect(refusal(await recordSlateAction({ ...m, mode: "dry", token: seen.receipt.token }))).toContain("only the operator confirms a slate's receipt (agent game-agent tried)");
      expect(refusal(await markVoiceAction({ ...N, slateId: "sl-1", voiceId: "r1-v1", verdict: "keep" }))).toContain("only the operator marks a candidate (agent game-agent tried)");
      expect(refusal(await pickSlateAction({ ...N, slateId: "sl-1", voiceId: "r1-v1", heardAt: AT }))).toContain("only the operator picks a cast voice (agent game-agent tried)");
    } finally {
      who.current = OWNER;
    }
  });

  it("is not a five-preview round to the room, whose read would call it broken", async () => {
    expect(roomLive(await readGame("lamps"), "real").rounds).toEqual({});
  });
});

describe("a live round, its vendor a fake", () => {
  it("has a failed and a waiting candidate among the ready ones while it records, and says the vendor's full slots", async () => {
    process.env["ELEVENLABS_API_KEY"] = "test-key-not-a-real-one";
    const clip = new Uint8Array(800).fill(20);
    let seen = "";
    vi.stubGlobal("fetch", async (input: unknown): Promise<Response> => {
      const url = String(input);
      if (url.endsWith("/v1/user/subscription")) return Response.json({ character_count: 1000, voice_slots_used: 30, voice_limit: 30 });
      if (url.includes("/design")) {
        // The design is the round's last: what the board shows at this moment is the round half way.
        const c = value(gameCasting(store, GAME, "marrow"));
        seen = c.rounds[0]?.candidates.map((x) => x.state).join(" ") ?? "";
        return Response.json({ previews: [1, 2, 3].map((p) => ({ generated_voice_id: `gen-${p}`, audio_base_64: Buffer.from(clip).toString("base64") })) });
      }
      if (url.includes("VoiceGideon0002")) return Response.json({ detail: "voice_not_found" }, { status: 404 });
      return new Response(clip, { headers: { "character-cost": "40" } });
    });
    const at = { slug: "lamps", roleId: "marrow", slateId: "sl-1" };
    const live = { mode: "live", by: "op", actor: OP, dryOnly: false } as const;
    const r = value(requestGameSlate(store, at, live));
    if (r.kind !== "receipt") throw new Error(r.kind);
    const made = value(requestGameSlate(store, at, { ...live, token: r.receipt.token }));
    if (made.kind !== "launched") throw new Error(made.kind);
    await run(made.jobId, false);
    expect(seen.split(" ")).toEqual(expect.arrayContaining(["failed", "waiting"]));
    const round = value(await castingAction({ slug: "lamps", roleId: "marrow" })).rounds[0];
    expect(round?.candidates.map((c) => c.state)).toEqual(["ready", "failed", "ready", "ready"]);
    expect(round?.candidates[1]?.error).toContain("404");

    const pick = value(await pickGameSlate(store, { ...at, voiceId: "r1-v4-p1", heardAt: AT, by: "op", actor: OP, dryOnly: false }));
    if (pick.kind !== "creating") throw new Error(pick.kind);
    await runJob(effectsFor(store, store.location), productionVoicesProducer({ store: () => ok(store) }), pick.jobId, { dryOnly: false });
    expect(value(await castingAction({ slug: "lamps", roleId: "marrow" })).making).toMatchObject({ voiceId: "r1-v4-p1", state: "failed", error: SLOTS });
    expect(roomLive(await readGame("lamps"), "real").casting["marrow"]?.making?.error).toBe(SLOTS);
    delete process.env["ELEVENLABS_API_KEY"];
    vi.stubGlobal("fetch", none);
  });
});

describe("the fixture side", () => {
  it("has the narrator's round to look at, a speaker with none, and no game it does not hold", async () => {
    expect((await fixtureGames.casting("the-tide-clock", NARRATOR))?.rounds[0]?.candidates.map((c) => c.state)).toEqual(["ready", "failed", "waiting", "ready"]);
    expect(await fixtureGames.casting("the-tide-clock", "wren")).toEqual({ rounds: [], cast: [] });
    expect(await fixtureGames.casting("nowhere", NARRATOR)).toBeUndefined();
  });
});
