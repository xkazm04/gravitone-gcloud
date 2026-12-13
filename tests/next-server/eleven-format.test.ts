// THE ELEVENLABS SOURCE IS THE BEST THE SEAT'S TIER ALLOWS (spark audio-control WP4, lib/music/outputFormat.ts).
//
// NO VENDOR IS CALLED. `fetch` is a STAND-IN ElevenLabs with a dummy key: it answers the subscription with a tier and
// every endpoint with canned bytes, and notes each request, so the real doors (speak, speakWithVoice, generateSfx,
// designVoices, composeMusic, composeDetailed) build their real wire requests against it. Nothing here is "live".
// Music is not on the ladder yet (lib/music/outputFormat.ts header): its request is pinned here as it was.

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const DIRS = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const p = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(p.join(os.tmpdir(), "gt-eleven-format-"));
  process.env["SOUND_STORE_DIR"] = p.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = p.join(dir, "ledger.json");
  process.env["SPEND_STORE"] = "memory";
  process.env["SPEND_STORE_DIR"] = p.join(dir, "spend");
  process.env["GRAVITONE_STORE_PATH"] = p.join(dir, "gravitone.sqlite");
  process.env["KNOWHOW_ROOT"] = p.join(dir, "knowhow");
  fs.mkdirSync(p.join(dir, "sound"), { recursive: true });
  return dir;
});

import { err, ok } from "@gt/domain/errors";
import { decodeStep } from "@gt/domain/steps/record";
import { VOICE } from "@gt/domain/steps/parts";
import { runJob } from "@gt/kernel/job-run";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { readPart, writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";

import { __resetMusicBudget } from "../../lib/music/budget.ts";
import { composeDetailed, composeMusic, generateSfx, speak, type SpokenLine } from "../../lib/music/elevenlabs.ts";
import { __resetOutputFormat, ELEVEN_FORMATS, outputFormatFor, processOutputFormat, secondsOfTake, speechSeed, tierReads, type ElevenEndpoint, type ElevenFormat } from "../../lib/music/outputFormat.ts";
import { __resetTtsBudget } from "../../lib/music/ttsBudget.ts";
import { designVoices, speakWithVoice } from "../../lib/music/voiceDesign.ts";
import { effectsOf, launchPartAct, partActReceipt } from "../../lib/producers/research.ts";
import { silentWav, voiceProducer, voiceUnits } from "../../lib/producers/voice.ts";
import { generateTake, parseGenerateRequest } from "../../lib/sound/generate.ts";
import { storeRoot } from "../../lib/sound/store.ts";

afterAll(() => {
  const fs = process.getBuiltinModule("node:fs");
  fs.rmSync(DIRS, { recursive: true, force: true });
});

const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

/* ── The stand-in vendor ──────────────────────────────────────────────────── */

type Call = { url: string; method: string; body: Record<string, unknown> | undefined };
let calls: Call[] = [];
/** What the subscription answers: a tier, no tier at all, or a failure. */
let plan: { tier: string } | "no-tier" | "fails" = "no-tier";

/** A 48 kHz mono 16-bit WAV of `seconds`: what wav_48000 answers. */
function wav48(seconds: number): Uint8Array<ArrayBuffer> {
  const n = Math.round(seconds * 48_000) * 2;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0, "ascii");
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8, "ascii");
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48_000, 24);
  b.writeUInt32LE(96_000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36, "ascii");
  b.writeUInt32LE(n, 40);
  return new Uint8Array(b);
}

/** The bytes an audio endpoint answers, in the format the URL asked for. */
const audioFor = (url: string): Uint8Array<ArrayBuffer> => (new URL(url).searchParams.get("output_format") === "wav_48000" ? wav48(0.5) : new Uint8Array(2_000).fill(7));

async function vendor(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input);
  const method = init?.method ?? "GET";
  const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
  calls.push({ url, method, body });
  const at = new URL(url).pathname;
  if (at === "/v1/user/subscription") {
    if (plan === "fails") return new Response("upstream down", { status: 503 });
    return Response.json({ character_count: 1000, voice_slots_used: 3, voice_limit: 30, ...(plan === "no-tier" ? {} : plan) });
  }
  if (at === "/v1/text-to-voice/design") {
    const audio = Buffer.alloc(800, 5).toString("base64");
    return Response.json({ previews: [1, 2, 3].map((n) => ({ audio_base_64: audio, generated_voice_id: `gen-${n}` })) }, { headers: { "character-cost": "120" } });
  }
  if (at.startsWith("/v1/text-to-speech/")) return new Response(audioFor(url), { headers: { "character-cost": "40" } });
  if (at === "/v1/sound-generation" || at === "/v1/music") return new Response(audioFor(url));
  if (at === "/v1/music/detailed") return new Response(audioFor(url), { headers: { "content-type": "audio/mpeg" } });
  throw new Error(`the stand-in has no ${url}`);
}

beforeEach(() => {
  calls = [];
  plan = "no-tier";
  __resetOutputFormat();
  __resetTtsBudget();
  __resetMusicBudget();
  process.env["ELEVENLABS_API_KEY"] = "stand-in-key-not-real";
  delete process.env["GRAVITONE_DRY_ONLY"];
  vi.stubGlobal("fetch", vendor);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env["ELEVENLABS_API_KEY"];
});

const VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";
const SCRIPT = "The tide does not wait for the harbourmaster, and neither do I, so hear me once and hear me well before the light goes.";
const subscriptionReads = (): number => calls.filter((c) => c.url.endsWith("/v1/user/subscription")).length;
const formatOf = (c: Call | undefined): string | null => (c === undefined ? null : new URL(c.url).searchParams.get("output_format"));
/** The sfx format: an unnamed one is the vendor's default, mp3_44100_128 (the URL in lib/music/outputFormat.ts). */
const sfxFormatOf = (c: Call | undefined): string | null => (c === undefined ? null : (formatOf(c) ?? "mp3_44100_128"));
const callTo = (part: string): Call | undefined => calls.find((c) => new URL(c.url).pathname.startsWith(part));

/** Every endpoint through its real door, once. */
async function callEach(): Promise<Record<ElevenEndpoint, Call | undefined> & { voiceTts: Call | undefined; detailed: Call | undefined }> {
  await speak("Scarcity alone does not make a price.", { voiceId: VOICE_ID, modelId: "eleven_multilingual_v2" });
  const tts = callTo("/v1/text-to-speech/");
  must(await speakWithVoice("Stay down.", { voiceId: "abcdefghij" }, { sleep: async () => undefined }));
  const voiceTts = calls.filter((c) => new URL(c.url).pathname.startsWith("/v1/text-to-speech/")).at(-1);
  await generateSfx({ text: "door slam, oak", durationSeconds: 1.5 });
  must(await designVoices({ brief: "a gravelly old harbourmaster", script: SCRIPT, count: 3 }, { sleep: async () => undefined }));
  await composeMusic({ positiveGlobalStyles: ["warm"], negativeGlobalStyles: [], sections: [{ name: "bed", durationMs: 12_000, positiveStyles: ["warm"], negativeStyles: [], directions: [], lyrics: [] }] });
  const music = calls.find((c) => new URL(c.url).pathname === "/v1/music");
  await composeDetailed({ prompt: "a warm bed", lengthMs: 10_000 });
  return { tts, voiceTts, sfx: callTo("/v1/sound-generation"), design: callTo("/v1/text-to-voice/design"), music, detailed: callTo("/v1/music/detailed") };
}

/* ── The table ────────────────────────────────────────────────────────────── */

describe("outputFormatFor", () => {
  const ENDPOINTS: readonly ElevenEndpoint[] = ["tts", "sfx", "design", "music"];
  const expected: readonly [string | undefined, Record<ElevenEndpoint, ElevenFormat>][] = [
    [undefined, { tts: "mp3_44100_128", sfx: "mp3_44100_128", design: "mp3_44100_128", music: "mp3_44100_128" }],
    ["free", { tts: "mp3_44100_128", sfx: "mp3_44100_128", design: "mp3_44100_128", music: "mp3_44100_128" }],
    ["starter", { tts: "mp3_44100_128", sfx: "mp3_44100_128", design: "mp3_44100_128", music: "mp3_44100_128" }],
    ["go", { tts: "mp3_44100_128", sfx: "mp3_44100_128", design: "mp3_44100_128", music: "mp3_44100_128" }],
    ["trial", { tts: "mp3_44100_128", sfx: "mp3_44100_128", design: "mp3_44100_128", music: "mp3_44100_128" }],
    ["grant_tier_1_2025_07_23", { tts: "mp3_44100_128", sfx: "mp3_44100_128", design: "mp3_44100_128", music: "mp3_44100_128" }],
    ["creator", { tts: "mp3_44100_192", sfx: "mp3_44100_192", design: "mp3_44100_192", music: "mp3_44100_192" }],
    ["pro", { tts: "wav_48000", sfx: "wav_48000", design: "mp3_44100_192", music: "mp3_44100_192" }],
    ["Pro", { tts: "wav_48000", sfx: "wav_48000", design: "mp3_44100_192", music: "mp3_44100_192" }],
    ["scale", { tts: "wav_48000", sfx: "wav_48000", design: "mp3_44100_192", music: "mp3_44100_192" }],
    ["scale_2024_08_10", { tts: "wav_48000", sfx: "wav_48000", design: "mp3_44100_192", music: "mp3_44100_192" }],
    ["growing_business", { tts: "wav_48000", sfx: "wav_48000", design: "mp3_44100_192", music: "mp3_44100_192" }],
    ["business", { tts: "wav_48000", sfx: "wav_48000", design: "mp3_44100_192", music: "mp3_44100_192" }],
    ["enterprise", { tts: "wav_48000", sfx: "wav_48000", design: "mp3_44100_192", music: "mp3_44100_192" }],
    ["professional", { tts: "mp3_44100_128", sfx: "mp3_44100_128", design: "mp3_44100_128", music: "mp3_44100_128" }],
  ];
  it("gives wav_48000 to Pro and above where the endpoint takes it, the best mp3 elsewhere, today's mp3 to the rest", () => {
    for (const [tier, row] of expected) for (const e of ENDPOINTS) expect(`${tier} ${e} ${outputFormatFor(tier, e)}`).toBe(`${tier} ${e} ${row[e]}`);
    expect(ELEVEN_FORMATS).toEqual(["wav_48000", "mp3_44100_192", "mp3_44100_128"]);
  });
});

/* ── Per tier x endpoint, on the wire ─────────────────────────────────────── */

describe("each door asks for its tier's format (stand-in fetch)", () => {
  const cases: readonly [typeof plan, ElevenFormat, ElevenFormat][] = [
    ["no-tier", "mp3_44100_128", "mp3_44100_128"],
    [{ tier: "starter" }, "mp3_44100_128", "mp3_44100_128"],
    [{ tier: "creator" }, "mp3_44100_192", "mp3_44100_192"],
    [{ tier: "pro" }, "wav_48000", "mp3_44100_192"],
    [{ tier: "scale_2024_08_10" }, "wav_48000", "mp3_44100_192"],
    [{ tier: "enterprise" }, "wav_48000", "mp3_44100_192"],
  ];
  for (const [p, wavable, mp3only] of cases) {
    it(`${typeof p === "string" ? p : p.tier}: tts/sfx ${wavable}, design ${mp3only}, music as before, the tier read once`, async () => {
      plan = p;
      const c = await callEach();
      expect(formatOf(c.tts)).toBe(wavable);
      expect(formatOf(c.voiceTts)).toBe(wavable);
      expect(sfxFormatOf(c.sfx)).toBe(wavable);
      // Below Creator the effect request is the one it always was: no query at all.
      if (wavable === "mp3_44100_128") expect(c.sfx?.url).toBe("https://api.elevenlabs.io/v1/sound-generation");
      expect(formatOf(c.design)).toBe(mp3only);
      // The format is a query parameter on every laddered door, never a body field.
      for (const x of [c.tts, c.voiceTts, c.sfx, c.design]) expect(x?.body !== undefined && "output_format" in x.body).toBe(false);
      // Music: today's request, untouched by the tier.
      for (const x of [c.music, c.detailed]) {
        expect(x?.url.includes("?")).toBe(false);
        expect(x?.body?.["output_format"]).toBe("mp3_44100_128");
      }
      expect(tierReads()).toBe(1);
    });
  }

  it("a wav answer comes back as audio/wav; an mp3 one as audio/mpeg", async () => {
    plan = { tier: "pro" };
    const line = await speak("Scarcity alone does not make a price.", { voiceId: VOICE_ID, modelId: "eleven_multilingual_v2" });
    expect(line).toMatchObject({ mime: "audio/wav", format: "wav_48000" });
    expect((await generateSfx({ text: "door slam, oak", durationSeconds: 1.5 })).audio.mime).toBe("audio/wav");
    expect(must(await speakWithVoice("Stay down.", { voiceId: "abcdefghij" }, { sleep: async () => undefined })).mime).toBe("audio/wav");
    expect((await composeDetailed({ prompt: "a warm bed", lengthMs: 10_000 })).audio.mime).toBe("audio/mpeg");
  });
});

/* ── The read, once, and its failure ──────────────────────────────────────── */

describe("the tier is read once per process", () => {
  it("a failed read falls back to mp3_44100_128 everywhere, is not retried, and says why on one line", async () => {
    plan = "fails";
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const c = await callEach();
    await speak("A price needs buyers.", { voiceId: VOICE_ID, modelId: "eleven_multilingual_v2" });
    for (const x of [c.tts, c.voiceTts, c.design]) expect(formatOf(x)).toBe("mp3_44100_128");
    expect(c.sfx?.url).toBe("https://api.elevenlabs.io/v1/sound-generation");
    expect(tierReads()).toBe(1);
    const formatLines = logged.mock.calls.map((a) => String(a[0])).filter((l) => l.startsWith("[music] format"));
    expect(formatLines).toHaveLength(1);
    expect(formatLines[0]).toContain("fallback=mp3_44100_128");
    expect(formatLines[0]).toContain("503");
    logged.mockRestore();
  });

  it("concurrent first calls share one read, through an injected reader", async () => {
    let n = 0;
    const read = async (): Promise<unknown> => {
      n += 1;
      return { tier: "creator" };
    };
    const got = await Promise.all([processOutputFormat("tts", read), processOutputFormat("sfx", read), processOutputFormat("design", read)]);
    expect(got).toEqual(["mp3_44100_192", "mp3_44100_192", "mp3_44100_192"]);
    expect(await processOutputFormat("music", read)).toBe("mp3_44100_192");
    expect(n).toBe(1);
    expect(subscriptionReads()).toBe(0);
  });

  it("a reader that throws is read once and leaves mp3_44100_128", async () => {
    let n = 0;
    const read = async (): Promise<unknown> => {
      n += 1;
      throw new Error("no network");
    };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await processOutputFormat("tts", read)).toBe("mp3_44100_128");
    expect(await processOutputFormat("sfx", read)).toBe("mp3_44100_128");
    expect(n).toBe(1);
    vi.restoreAllMocks();
  });
});

/* ── The seed ─────────────────────────────────────────────────────────────── */

describe("the pinned seed", () => {
  it("is sha256(voice + newline + text)'s first 4 bytes, unsigned, the same every time", () => {
    const s = speechSeed(VOICE_ID, "Stay down.");
    expect(s).toBe(speechSeed(VOICE_ID, "Stay down."));
    expect(s).not.toBe(speechSeed(VOICE_ID, "Stay down!"));
    expect(s).not.toBe(speechSeed("abcdefghij", "Stay down."));
    const crypto = process.getBuiltinModule("node:crypto");
    expect(s).toBe(crypto.createHash("sha256").update(`${VOICE_ID}\nStay down.`).digest().readUInt32BE(0));
    expect(Number.isInteger(s) && s >= 0 && s <= 4_294_967_295).toBe(true);
  });

  it("rides on speech (the text sent, tags included) and on nothing else", async () => {
    plan = { tier: "pro" };
    const c = await callEach();
    expect(c.tts?.body?.["seed"]).toBe(speechSeed(VOICE_ID, "Scarcity alone does not make a price."));
    must(await speakWithVoice("Stay down.", { voiceId: "abcdefghij", direction: "whispered" }, { sleep: async () => undefined }));
    const tagged = calls.filter((x) => new URL(x.url).pathname === "/v1/text-to-speech/abcdefghij").at(-1);
    expect(tagged?.body?.["seed"]).toBe(speechSeed("abcdefghij", "[whispered] Stay down."));
    expect(c.voiceTts?.body?.["seed"]).toBe(speechSeed("abcdefghij", "Stay down."));
    for (const x of [c.sfx, c.design, c.music, c.detailed]) expect(x?.body !== undefined && "seed" in x.body).toBe(false);
  });
});

/* ── Stored as what it is ─────────────────────────────────────────────────── */

describe("a wav take is stored and sized as a wav", () => {
  it("an sfx take served as wav_48000 lands in the sound store as audio/wav with a .wav file", async () => {
    plan = { tier: "pro" };
    const take = await generateTake(
      parseGenerateRequest({ kind: "sfx", provider: "elevenlabs", op: "sfx", prompt: "door slam, oak", negative: null, durationS: 1.5, loop: false, technique: [], terms: { genre: [], mood: [], instrument: [], sfxCategory: "impact" }, tempoBpm: null, key: null, origin: "lab", sourceTakeId: null, editModes: null, plan: null, huntId: null, nodeId: null, title: "impact · 1/1" }),
    );
    expect(take.file?.mime).toBe("audio/wav");
    expect(take.file?.path.endsWith(".wav")).toBe(true);
    const stored = readFileSync(path.join(storeRoot(), take.file?.path ?? ""));
    expect(stored.subarray(0, 4).toString("ascii")).toBe("RIFF");
  });

  it("secondsOfTake reads a WAV by its header and an MP3 by its format's bit rate", () => {
    expect(secondsOfTake(wav48(1.5), "audio/wav", "wav_48000")).toBeCloseTo(1.5, 6);
    expect(secondsOfTake(silentWav(2), "audio/wav")).toBeCloseTo(2, 6);
    expect(secondsOfTake(new Uint8Array(32_000), "audio/mpeg")).toBe(2);
    expect(secondsOfTake(new Uint8Array(32_000), "audio/mpeg", "mp3_44100_128")).toBe(2);
    expect(secondsOfTake(new Uint8Array(48_000), "audio/mpeg", "mp3_44100_192")).toBe(2);
  });
});

/* ── The voice producer sizes an unmeasured wav take by its header ────────── */

const OP = { kind: "operator", id: "op" } as const;
const NOW = Date.parse("2026-12-13T09:00:00Z");
const ID = "ex1";
const PART = `${ID}/voice`;
const REF = { projectId: ID, partId: PART, act: "record-line", target: "line-card-1" };
const CARDS = [{ id: "card-1", section: "s1", title: "card 1", caption: "Bitcoin is scarce by design.", state: "drawn" as const }];

let kernels: Kernel[] = [];
afterEach(() => {
  for (const k of kernels) k.close();
  kernels = [];
});

function explainer(): Store {
  const fs = process.getBuiltinModule("node:fs");
  const dir = fs.mkdtempSync(path.join(DIRS, "w-"));
  const k = must(openKernel(path.join(dir, "k.sqlite"), { snapshotDir: dir }));
  kernels.push(k);
  must(compose(k.store, { recipe: "explainer", title: "Why bitcoin" }, OP, { id: ID }));
  must(writePart(k.store, { projectId: ID, partId: `${ID}/strips`, baseRev: "current", act: "land", op: { seed: "strips" }, label: "strips", by: { kind: "machine", id: "seed" }, next: () => ok({ strips: { cards: CARDS } }) }));
  return k.store;
}

async function liveTake(spoken: Omit<SpokenLine, "characters" | "costBasis" | "ms">): Promise<{ seconds: unknown; mime: unknown; measured: string[] }> {
  const store = explainer();
  const receipt = must(partActReceipt(store, REF, voiceUnits, { mode: "live", now: NOW }));
  const l = must(launchPartAct(store, REF, voiceUnits, { mode: "live", now: NOW, token: receipt.token, actor: OP, dryOnly: false }));
  if (l.kind !== "launched") throw new Error("stale");
  const measured: string[] = [];
  const engines = {
    speak: async (): Promise<SpokenLine> => ({ ...spoken, characters: 28, costBasis: "estimated", usd: 0.002, ms: 900 }),
    measure: async (file: string) => {
      measured.push(path.basename(file));
      return err("unavailable", "no sidecar in this test");
    },
  };
  expect(must(await runJob(effectsOf(store), voiceProducer("cloud.elevenlabs", {}, engines), l.jobId, { dryOnly: false })).outcome).toBe("done");
  const v = must(decodeStep(VOICE, must(readPart(store, { projectId: ID, partId: PART })).records.get("voice") ?? {}));
  const take = v.takes[v.byLine["line-card-1"]?.active ?? ""];
  return { seconds: take?.seconds, mime: take?.blob?.mime, measured };
}

describe("lib/producers/voice.ts on a wav take", () => {
  it("stores a wav_48000 line as audio/wav, hands the sidecar a .wav, and sizes it by its header when unmeasured", async () => {
    const t = await liveTake({ bytes: wav48(2.4), mime: "audio/wav", format: "wav_48000" });
    expect(t).toEqual({ seconds: 2.4, mime: "audio/wav", measured: ["take.wav"] });
  });

  it("sizes an unmeasured mp3_44100_192 line at 24,000 bytes a second", async () => {
    const t = await liveTake({ bytes: new Uint8Array(60_000).fill(1), mime: "audio/mpeg", format: "mp3_44100_192" });
    expect(t).toEqual({ seconds: 2.5, mime: "audio/mpeg", measured: ["take.mp3"] });
  });
});
