// CASTING A GAME'S VOICES BY SLATE (spark game-engine WP-V) - lib/games/cast.ts, lib/producers/voiceSlate*.ts and the MCP ops
// over a temp kernel and a temp GAMES_STORE_DIR. The vendor is a FAKE fetch under the real doors (lib/music/voiceLibrary.ts,
// voiceDesign.ts), so what is asserted is what would go on the wire; ffmpeg is a fake spawn that knows each clip's loudness.
// No vendor is reached.

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-voice-slate-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { SlateRoundView } from "@gt/domain/voiceSlate";
import { retry } from "@gt/kernel/job";
import { runJob } from "@gt/kernel/job-run";
import { openKernel, type Kernel } from "@gt/kernel/kernel";

import type { McpDeps } from "../../app/_server/mcp/op.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import type { Spawn } from "../../lib/foundry/scout/ingest.ts";
import { gameSlate, markGameVoice, pickGameSlate, proposeGameSlate, requestGameSlate } from "../../lib/games/cast.ts";
import { appendGameSay } from "../../lib/games/relay.ts";
import { readGame } from "../../lib/games/store.ts";
import { speechSeed } from "../../lib/music/outputFormat.ts";
import { __resetTtsBudget } from "../../lib/music/ttsBudget.ts";
import { effectsFor } from "../../lib/producers/extract.ts";
import { productionVoicesProducer } from "../../lib/producers/productionVoices.ts";

const OP = { kind: "operator", id: "op" } as const;
const AGENT = { kind: "agent", id: "game-agent" } as const;
const AT = "2026-12-08T10:00:00.000Z";
const PLAIN = "The lamps are out on Gantry Row, and the inspector's boots are on the stair. Hand me the letter and say nothing.";
const LINES = [{ register: "hushed", text: "[whispers] He is still here." }, { register: "plain", text: PLAIN }, { register: "dry", text: "[dryly] How kind of him." }];

function game(slug: string): Game {
  const say = (roleId: string, p: string) => [PLAIN, "He is still here.", "How kind of him."].map((text, i) => ({ id: `${p}${i}`, roleId, text, takes: [] }));
  return {
    slug,
    title: "Lamps",
    concepts: [],
    start: "s-1",
    flags: [],
    roles: [{ id: "marrow", name: "Marrow", card: "An old dock automaton, rust-red plating, one cracked lamp eye." }],
    locations: [{ id: "docks", name: "Docks", card: "Wet docks." }],
    screens: [{ id: "s-1", title: "Stair", happens: "Boots on the stair.", locationId: "docks", roleIds: ["marrow"], lines: [...say("marrow", "m"), ...say("narrator", "n")], choices: [] }],
    createdAt: AT,
    updatedAt: AT,
  };
}

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const says = (r: Result<unknown>): string => (r.ok ? "ok" : r.error.message);

/* ── The fake vendor ──────────────────────────────────────────────────────── */

type Call = { readonly url: string; readonly body?: Readonly<Record<string, unknown>> };
let calls: Call[] = [];
/** Voice ids whose speech the vendor refuses, the slots it reports, and a call after which the process "dies". */
let broken: Readonly<Record<string, number>> = {};
let slots: Readonly<Record<string, unknown>> = { voice_slots_used: 12, voice_limit: 30 };
const clip = (fill: number): Uint8Array<ArrayBuffer> => new Uint8Array(800).fill(fill);

const listed = (voice_id: string, name: string, over: Readonly<Record<string, unknown>> = {}) => ({ voice_id, name, public_owner_id: "pub-1", gender: "male", age: "old", accent: "irish", descriptive: "", use_case: "characters_animation", category: "professional", language: "en", description: `${name}, in his own words.`, cloned_by_count: 10, notice_period: 730, rate: 1, fiat_rate: null, live_moderation_enabled: false, preview_url: "https://x/y.mp3", ...over });
const SHELF = [listed("VoiceCormac0001", "Cormac - Dry storyteller"), listed("VoiceGideon0002", "Gideon"), listed("VoiceMarta00003", "Marta"), listed("VoiceOdile00004", "Odile"), listed("VoicePriced0005", "Priced", { rate: 2, fiat_rate: 0.2 }), listed("VoiceWatched006", "Watched", { live_moderation_enabled: true }), listed("VoiceLeaving007", "Leaving", { disable_at_unix: 1_900_000_000 })];

/** A clip's first byte says who and which line: the fake ffmpeg reads its loudness off it. */
const fillOf = (voiceId: string, text: string): number => (text.startsWith("[whispers]") ? 33 : 24) + (voiceId === "VoiceGideon0002" ? 6 : 0);

async function vendor(input: unknown, init?: RequestInit): Promise<Response> {
  const url = String(input);
  const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
  calls.push({ url, ...(body === undefined ? {} : { body }) });
  if (url.includes("/v1/shared-voices")) return Response.json({ voices: SHELF, has_more: true });
  if (url.endsWith("/v1/user/subscription")) return Response.json({ character_count: 1000, ...slots });
  if (url.includes("/v1/text-to-voice/design")) return Response.json({ previews: [1, 2, 3].map((p) => ({ generated_voice_id: `gen-${p}`, audio_base_64: Buffer.from(clip(20 + p)).toString("base64") })) });
  if (url.endsWith("/v1/text-to-voice")) return Response.json({ voice_id: "CreatedVoice0001" });
  const voiceId = /text-to-speech\/([A-Za-z0-9]+)/.exec(url)?.[1] ?? "";
  const status = broken[voiceId];
  if (status !== undefined) return Response.json({ detail: "voice_not_found" }, { status });
  return new Response(clip(fillOf(voiceId, String(body?.["text"]))), { headers: { "character-cost": "40" } });
}
const spoken = (): readonly Call[] => calls.filter((c) => c.url.includes("/v1/text-to-speech/"));
const designs = (): number => calls.filter((c) => c.url.includes("/text-to-voice/design")).length;

/** ffmpeg: a clip of byte b is at -b LUFS, and a gain of g dB writes one at g - b. */
const ffmpeg: Spawn = async (_bin, args) => {
  const from = args[args.indexOf("-i") + 1] ?? "";
  const gain = Number(/volume=(-?[\d.]+)dB/.exec(args[args.indexOf("-af") + 1] ?? "")?.[1] ?? 0);
  const lufs = gain - (readFileSync(from)[0] ?? 0);
  if (args.includes("-y")) writeFileSync(args.at(-1) ?? "", clip(Math.abs(Math.round(lufs))));
  return { ok: true, stdout: Buffer.alloc(0), stderr: `[Parsed_ebur128_0] Summary:\n\n  Integrated loudness:\n    I:         ${lufs.toFixed(1)} LUFS\n` };
};

let k: Kernel;
const run = (jobId: string, dryOnly = false) => runJob(effectsFor(k.store, k.store.location), productionVoicesProducer({ store: () => ok(k.store), engines: { spawn: ffmpeg, ffmpeg: "ffmpeg", deps: { sleep: async () => undefined } } }), jobId, { dryOnly });

beforeEach(() => {
  calls = [];
  broken = {};
  slots = { voice_slots_used: 12, voice_limit: 30 };
  __resetTtsBudget();
  process.env["ELEVENLABS_API_KEY"] = "test-key-not-a-real-one";
  vi.stubGlobal("fetch", vendor);
  const dir = mkdtempSync(path.join(ROOT, "k-"));
  k = must(openKernel(path.join(dir, "k.sqlite"), { snapshotDir: dir }));
  mkdirSync(path.join(ROOT, "games", "lamps"), { recursive: true });
  writeFileSync(path.join(ROOT, "games", "lamps", "game.json"), JSON.stringify(game("lamps")));
});
afterEach(() => {
  k.close();
  vi.unstubAllGlobals();
  delete process.env["ELEVENLABS_API_KEY"];
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/* ── The walk ─────────────────────────────────────────────────────────────── */

const DESIGNED = { description: "An old man with a soft Irish accent, low and slow, gravel under the quiet words.", axis: "weight", why: "the far end" };
const lib = (voiceId: string, axis: string) => ({ voiceId, axis, why: "fits" });
const ASK = { brief: "An old automaton who has seen inspectors before.", lines: LINES, candidates: [lib("VoiceCormac0001", "accent"), lib("VoiceGideon0002", "age"), lib("VoiceMarta00003", "gender"), DESIGNED] };

async function rpc(op: string, args: Record<string, unknown>): Promise<{ isError?: boolean; structuredContent: Record<string, unknown> }> {
  const none = (): Promise<never> => Promise.reject(new Error("not reached"));
  const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => ok(k.store) };
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op, ...args } } }, { agent: { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: AGENT }, deps, mode: "family", version: "0" });
  return ((await r.json()) as { result: { isError?: boolean; structuredContent: Record<string, unknown> } }).result;
}

const at = (roleId: string, slateId?: string) => ({ slug: "lamps", roleId, ...(slateId === undefined ? {} : { slateId }) });
const input = (mode: "dry" | "live") => ({ mode, by: "op", actor: OP, dryOnly: mode === "dry" });
const propose = (roleId: string, ask: unknown = ASK) => proposeGameSlate(k.store, { slug: "lamps", roleId, ask, by: "game-agent", actor: AGENT });

function confirm(roleId: string, mode: "dry" | "live"): string {
  const seen = must(requestGameSlate(k.store, at(roleId), input(mode)));
  if (seen.kind !== "receipt") throw new Error("expected a receipt");
  const made = must(requestGameSlate(k.store, at(roleId), { ...input(mode), token: seen.receipt.token }));
  if (made.kind !== "launched") throw new Error(`expected a launch, got ${made.kind}`);
  return made.jobId;
}
const view = (roleId: string): SlateRoundView => must(gameSlate(k.store, "lamps", roleId));
const pick = (roleId: string, slateId: string, voiceId: string, o: { readonly heardAt?: string; readonly agent?: true } = { heardAt: AT }) => pickGameSlate(k.store, { slug: "lamps", roleId, slateId, voiceId, ...(o.heardAt === undefined ? {} : { heardAt: o.heardAt }), by: "x", actor: o.agent === true ? AGENT : OP, dryOnly: false });

async function recorded(roleId = "marrow"): Promise<string> {
  await rpc("voice_search", { search: "old irish" });
  must(propose(roleId));
  const jobId = confirm(roleId, "live");
  expect(must(await run(jobId)).outcome).toBe("done");
  return jobId;
}

describe("the agent's half, over MCP", () => {
  it("searches free, in compact rows, and leaves out what may not be cast", async () => {
    const r = await rpc("voice_search", { search: "old irish", gender: "male", limit: 10 });
    const url = new URL(calls[0]?.url ?? "");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ search: "old irish", gender: "male", page_size: "10", page: "0", language: "en" });
    expect(r.structuredContent).toMatchObject({ leftOut: 3, next: 1 });
    const rows = r.structuredContent["voices"] as readonly Record<string, unknown>[];
    expect(rows.map((v) => v["name"])).toEqual(["Cormac - Dry storyteller", "Gideon", "Marta", "Odile"]);
    expect(JSON.stringify(rows[0])).not.toMatch(/https|preview|ownerId/);
  });

  it("proposes a slate and reads the round back with the owner's marks; it can confirm, mark and pick nothing", async () => {
    // A voice no search has answered cannot be proposed.
    expect(await rpc("cast_propose", { slug: "lamps", roleId: "marrow", ...ASK })).toMatchObject({ isError: true, structuredContent: { code: "not-found" } });
    await rpc("voice_search", {});
    const made = await rpc("cast_propose", { slug: "lamps", roleId: "marrow", ...ASK });
    expect(made.structuredContent).toMatchObject({ slateId: "sl-1", candidates: [{ id: "r1-v1", name: "Cormac" }, { id: "r1-v2" }, { id: "r1-v3" }, { id: "r1-v4" }] });
    expect(calls.every((c) => c.url.includes("shared-voices"))).toBe(true);

    const seen = must(requestGameSlate(k.store, at("marrow"), { ...input("dry"), actor: AGENT }));
    if (seen.kind !== "receipt") throw new Error("expected a receipt");
    expect(says(requestGameSlate(k.store, at("marrow"), { ...input("dry"), actor: AGENT, token: seen.receipt.token }))).toMatch(/only the operator confirms/);
    must(await run(confirm("marrow", "live")));
    expect(says(markGameVoice(k.store, "lamps", "marrow", { slateId: "sl-1", voiceId: "r1-v1", verdict: "keep", actor: AGENT }))).toMatch(/only the operator marks/);
    expect(says(await pick("marrow", "sl-1", "r1-v1", { heardAt: AT, agent: true }))).toMatch(/only the operator picks/);

    must(markGameVoice(k.store, "lamps", "marrow", { slateId: "sl-1", voiceId: "r1-v1", verdict: "keep", words: "this, but drier", actor: OP }));
    const read = (await rpc("cast_read", { slug: "lamps", roleId: "marrow" })).structuredContent;
    expect(read).toMatchObject({ scriptLines: 3, round: { slateId: "sl-1", state: "done", characters: 0 } });
    const round = read["round"] as { candidates: readonly { voices: readonly unknown[] }[] };
    expect(round.candidates[0]?.voices).toEqual([{ id: "r1-v1", heard: true, verdict: "keep", words: "this, but drier" }]);
    expect(JSON.stringify(read)).not.toContain("/api/");
  });
});

describe("answering the owner's say", () => {
  it("files the turn beside the slate, and refuses a say the game never heard before filing anything", async () => {
    await rpc("voice_search", {});
    const lost = await rpc("cast_propose", { slug: "lamps", roleId: "marrow", ...ASK, replying: "gs-nobody" });
    expect(lost.isError).toBe(true);
    expect(gameSlate(k.store, "lamps", "marrow").ok).toBe(false);
    const say = must(appendGameSay(k.store, { slug: "lamps", text: "cast Marrow" }, OP));
    const made = await rpc("cast_propose", { slug: "lamps", roleId: "marrow", ...ASK, replying: say.turnId });
    expect(made.isError).toBeUndefined();
    expect(made.structuredContent["turnId"]).toBeTypeOf("string");
  });
});

describe("a recorded round", () => {
  it("states characters per candidate and in total, then sends every line whole on v4 with the cast's settings", async () => {
    await rpc("voice_search", {});
    must(propose("marrow"));
    const seen = must(requestGameSlate(k.store, at("marrow"), input("live")));
    const each = LINES.reduce((n, l) => n + l.text.length, 0);
    const design = 3 * LINES.map((l) => l.text.replace(/\[\w+\] /, "")).join(" ").length;
    expect(seen.bill.candidates.map((c) => c.characters)).toEqual([each, each, each, design]);
    expect(seen.bill.characters).toBe(3 * each + design);
    if (seen.kind !== "receipt") throw new Error("expected a receipt");
    expect(seen.receipt.lines.map((l) => l.units)).toEqual([each, each, each, design]);
    expect(seen.receipt.lines[0]).toMatchObject({ model: "eleven_v4", usd: null });
    expect(spoken()).toHaveLength(0);

    must(await run(confirm("marrow", "live")));
    expect(spoken()).toHaveLength(9);
    expect(spoken()[0]?.body).toEqual({ text: LINES[0]?.text, model_id: "eleven_v4", voice_settings: { stability: 0.45, similarity_boost: 0.8 }, seed: speechSeed(/text-to-speech\/(\w+)/.exec(spoken()[0]?.url ?? "")?.[1] ?? "", LINES[0]?.text ?? "") });
    const d = calls.find((c) => c.url.includes("/text-to-voice/design"))?.body;
    expect(d).toMatchObject({ model_id: "eleven_ttv_v3", guidance_scale: 4 });
    expect(String(d?.["text"])).not.toContain("[");
    expect("quality" in (d ?? {})).toBe(false);
    expect(view("marrow")).toMatchObject({ creditsUsed: 360, bill: { characters: 0 } });
  });

  it("levels each candidate by its plain line, so a whisper stays a whisper", async () => {
    await recorded();
    const lufs = view("marrow").candidates.map((c) => c.voices.map((v) => v.clips.map((x) => x.lufs)));
    // Cormac speaks at -24 and whispers at -33, Gideon at -30 and -39: both plain lines land at -18, both whispers 9 below.
    expect(lufs[0]).toEqual([[-27, -18, -18]]);
    expect(lufs[1]).toEqual([[-27, -18, -18]]);
    expect(lufs[3]).toEqual([[-18], [-18], [-18]]);
  });

  it("keeps the others when one candidate fails, and recording again buys only that one", async () => {
    broken = { VoiceGideon0002: 404 };
    await recorded();
    expect(view("marrow").candidates.map((c) => c.state)).toEqual(["ready", "failed", "ready", "ready"]);
    expect(view("marrow").candidates[1]?.error).toMatch(/voice_not_found/);
    broken = {};
    calls = [];
    const again = confirm("marrow", "live");
    expect(again).toMatch(/:sl-1:a2$/);
    must(await run(again));
    expect(spoken().map((c) => c.url.includes("VoiceGideon0002"))).toEqual([true, true, true]);
    expect(designs()).toBe(0);
    expect(view("marrow").candidates.every((c) => c.state === "ready")).toBe(true);
    expect(says(requestGameSlate(k.store, at("marrow"), input("live")))).toMatch(/every candidate of sl-1 is recorded/);
  });

  it("stops for the account's failures, and a resume between two candidates buys only what is missing", async () => {
    await rpc("voice_search", {});
    must(propose("marrow"));
    const jobId = confirm("marrow", "live");
    // The key is refused once the first candidate is stored: a stop between two candidates.
    broken = { VoiceGideon0002: 401 };
    expect(must(await run(jobId)).outcome).toBe("failed");
    expect(view("marrow").candidates.map((c) => c.state)).toEqual(["ready", "waiting", "waiting", "waiting"]);
    broken = {};
    calls = [];
    must(retry(k.store, jobId as Parameters<typeof retry>[1], OP));
    expect(must(await run(jobId)).outcome).toBe("done");
    expect(spoken()).toHaveLength(6);
    expect(spoken().some((c) => c.url.includes("VoiceCormac0001"))).toBe(false);
    expect(designs()).toBe(1);
  });

  it("a crash between two candidates buys only what is missing", async () => {
    await rpc("voice_search", {});
    must(propose("marrow"));
    const jobId = confirm("marrow", "live");
    // The process dies as the second candidate begins: the drive throws out of its step, as a lost fence does.
    const real = productionVoicesProducer({ store: () => ok(k.store), engines: { spawn: ffmpeg, ffmpeg: "ffmpeg", deps: { sleep: async () => undefined } } });
    const dying = { ...real, perform: (async (step, ctx) => { if (step.name.includes("r1-v2")) throw new Error("the process died"); return real.perform(step, ctx); }) as typeof real.perform };
    const died = await runJob(effectsFor(k.store, k.store.location), dying, jobId, { dryOnly: false }).catch((x: unknown) => x);
    expect(died).toBeDefined();
    expect(spoken()).toHaveLength(3);
    calls = [];
    must(retry(k.store, jobId as Parameters<typeof retry>[1], OP));
    expect(must(await run(jobId)).outcome).toBe("done");
    expect(spoken().some((c) => c.url.includes("VoiceCormac0001"))).toBe(false);
    expect(spoken()).toHaveLength(6);
  });
});

describe("the second round", () => {
  it("carries the marks and the kept voices, whose clips are not bought again", async () => {
    await recorded();
    must(markGameVoice(k.store, "lamps", "marrow", { slateId: "sl-1", voiceId: "r1-v1", verdict: "keep", words: "drier", actor: OP }));
    must(markGameVoice(k.store, "lamps", "marrow", { slateId: "sl-1", voiceId: "r1-v4-p3", verdict: "keep", actor: OP }));
    must(markGameVoice(k.store, "lamps", "marrow", { slateId: "sl-1", voiceId: "r1-v2", verdict: "no", actor: OP }));
    const was = view("marrow");
    const s = must(propose("marrow", { brief: "Drier.", candidates: [lib("VoiceOdile00004", "pace"), { ...DESIGNED, description: "A middle-aged woman, dry and flat, quick, with no warmth in it at all.", axis: "pace" }] }));
    expect(s.after).toMatchObject({ slateId: "sl-1", marks: [{ voiceId: "r1-v1", verdict: "keep", words: "drier" }, { voiceId: "r1-v2", verdict: "no" }, { voiceId: "r1-v4-p3", verdict: "keep" }] });
    expect(view("marrow").bill.candidates.map((c) => c.characters > 0)).toEqual([false, false, true, true]);
    calls = [];
    must(await run(confirm("marrow", "live")));
    expect(spoken()).toHaveLength(3);
    expect(designs()).toBe(1);
    const now = view("marrow");
    expect(now.candidates[0]?.voices[0]?.clips).toEqual(was.candidates[0]?.voices[0]?.clips);
    expect(now.candidates[1]?.voices.map((v) => [v.id, v.clips[0]?.url])).toEqual([["r2-v2-p3", was.candidates[3]?.voices[2]?.clips[0]?.url]]);
  });
});

describe("the pick", () => {
  it("casts a library voice at once, with no create job, on the engine and settings it was heard on", async () => {
    await recorded();
    expect(says(await pick("marrow", "sl-1", "r1-v1", {}))).toMatch(/play this voice/);
    expect(must(await pick("marrow", "sl-1", "r1-v1"))).toEqual({ kind: "cast", voiceId: "VoiceCormac0001" });
    expect((await readGame("lamps")).roles[0]).toMatchObject({ voiceId: "VoiceCormac0001", voice: { source: "library", name: "Cormac - Dry storyteller", model: "eleven_v4", ownerId: "pub-1", noticeDays: 730, settings: { stability: 0.45, similarity: 0.8 } } });
    expect(calls.some((c) => c.url.endsWith("/v1/text-to-voice"))).toBe(false);
  });

  it("creates a designed voice from the preview picked, and refuses on full slots before asking for it", async () => {
    await recorded("narrator");
    slots = { voice_slots_used: 30, voice_limit: 30 };
    const made = must(await pick("narrator", "sl-1", "r1-v4-p2"));
    if (made.kind !== "creating") throw new Error("expected a create job");
    const full = must(await run(made.jobId));
    expect(full.outcome).toBe("failed");
    expect(full.job?.error?.message).toMatch(/30 of 30 voice slots are used/);
    expect(calls.some((c) => c.url.endsWith("/v1/text-to-voice"))).toBe(false);
    expect((await readGame("lamps")).narrator).toBeUndefined();

    slots = { voice_slots_used: 29, voice_limit: 30 };
    expect(must(await pick("narrator", "sl-1", "r1-v4-p2"))).toEqual(made);
    must(await run(made.jobId));
    expect(calls.find((c) => c.url.endsWith("/v1/text-to-voice"))?.body).toMatchObject({ generated_voice_id: "gen-2", voice_name: "Lamps narrator" });
    expect((await readGame("lamps")).narrator).toEqual({ voiceId: "CreatedVoice0001", voice: { source: "designed", name: "Lamps narrator", model: "eleven_v3" } });
  });
});

describe("a dry round, end to end", () => {
  it.each(["marrow", "narrator"])("%s: silence, no vendor, and a stand-in that is no cast", async (roleId) => {
    await rpc("voice_search", {});
    must(propose(roleId));
    calls = [];
    const jobId = confirm(roleId, "dry");
    expect(must(await run(jobId, true)).outcome).toBe("done");
    const v = view(roleId);
    expect(v.job).toMatchObject({ state: "done", dry: true });
    expect(v.candidates.every((c) => c.state === "ready" && c.voices.every((x) => x.clips.length > 0))).toBe(true);
    must(markGameVoice(k.store, "lamps", roleId, { slateId: "sl-1", voiceId: "r1-v2", verdict: "keep", actor: OP }));
    must(await pick(roleId, "sl-1", "r1-v2"));
    const g = await readGame("lamps");
    expect(roleId === "narrator" ? g.narrator : g.roles[0]).toMatchObject({ voiceId: "VoiceGideon0002", voiceDry: true });
    const made = must(await pick(roleId, "sl-1", "r1-v4-p1"));
    if (made.kind !== "creating") throw new Error("expected a create job");
    expect(must(await run(made.jobId, true)).outcome).toBe("done");
    expect(calls).toEqual([]);
    // Rehearsed dry, then recorded live: the silence is not counted as bought.
    expect(v.bill.characters).toBeGreaterThan(0);
    must(await run(confirm(roleId, "live")));
    expect(spoken()).toHaveLength(9);
    must(await pick(roleId, "sl-1", "r1-v1"));
    expect(says(requestGameSlate(k.store, at(roleId), input("dry")))).toMatch(/recorded live/);
  });
});
