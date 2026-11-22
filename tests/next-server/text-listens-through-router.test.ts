// BOTH PAID AUDIO LISTENS GO THROUGH THE REASONING ENGINE.
//
// lib/music-clip/gemini.ts (turn `lyric-times`) and pipeline/track-mirror/listen.mts
// (turn `track-listen`) were bare POSTs: in no [text] line, no recorded turn, no
// text spend count. Here the REAL router and the REAL google adapter run over a
// stubbed globalThis.fetch (set before the engine loads), so nothing reaches a
// network, and the evidence is what the engine's three sinks saw.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const VARS = ["GOOGLE_AI_API_KEY", "GOOGLE_TEXT_BASE_URL", "TEXT_ENV", "SPEND_STORE", "LIGHTTRACK_DISABLE", "GRAVITONE_STORE_PATH"] as const;
const saved: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
let dir = "";
let sent: { url: string; body: { contents: { parts: { inlineData?: { data: string } }[] }[]; generationConfig: Record<string, unknown> }; headers: Record<string, string> }[] = [];

beforeAll(() => {
  for (const v of VARS) saved[v] = process.env[v];
  dir = mkdtempSync(join(tmpdir(), "gt-text-listens-"));
  process.env.GRAVITONE_STORE_PATH = join(dir, "store.sqlite");
  process.env.SPEND_STORE = "memory";
  process.env.LIGHTTRACK_DISABLE = "1";
  process.env.TEXT_ENV = "local";
  process.env.GOOGLE_AI_API_KEY = "test-key-FAKE-0123456789";
  process.env.GOOGLE_TEXT_BASE_URL = "http://stub.invalid/v1";
  globalThis.fetch = (async (url: string, init: { body: string; headers: Record<string, string> }) => {
    sent.push({ url: String(url), body: JSON.parse(init.body), headers: init.headers });
    const answer = { lines: [{ id: "L001", startS: 2, endS: 3 }], sections: [], genres: ["x"] };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } }), { status: 200 });
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
  for (const v of VARS) {
    if (saved[v] === undefined) delete process.env[v];
    else process.env[v] = saved[v];
  }
  rmSync(dir, { recursive: true, force: true });
});
afterEach(() => {
  sent = [];
  vi.restoreAllMocks();
});

describe("listens through lib/text", () => {
  it("lyric-times: the audio call is a [text] line, a recorded turn and a booked spend, on the pinned model", async () => {
    const lines = vi.spyOn(console, "log").mockImplementation(() => {});
    const { askGeminiForLineTimes } = await import("@/lib/music-clip/gemini");
    const { turnStats } = await import("@/lib/text/stats");
    const { textSpendStats } = await import("@/lib/text/spend");
    const before = (await textSpendStats()).counters.unpriced;

    const a = await askGeminiForLineTimes({ audio: new Uint8Array([1, 2, 3]), mimeType: "audio/mp3", lines: [{ id: "L001", text: "one" }], durationS: 30 });
    expect(a.ok).toBe(true);
    expect(a.ok && a.model).toBe("gemini-3.8-flash");

    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe("http://stub.invalid/v1/models/gemini-3.8-flash:generateContent");
    expect(JSON.stringify(sent[0]!.body)).not.toContain("test-key");
    const parts = sent[0]!.body.contents[0].parts;
    expect(parts.find((p) => p.inlineData)?.inlineData?.data).toBe("AQID");
    expect(sent[0]!.body.generationConfig).toMatchObject({ temperature: 0, responseMimeType: "application/json" });

    const line = lines.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[text] lyric-times ok"));
    expect(line, "no [text] lyric-times line").toMatch(/provider=google model=gemini-3\.8-flash .* sha=[0-9a-f]{12} /);
    expect(turnStats().some((t) => t.turn === "lyric-times" && t.ok && t.promptSha?.length === 12)).toBe(true);
    // The text spend count: an unpriced turn is counted, not free (spend.ts).
    expect((await textSpendStats()).counters.unpriced).toBe(before + 1);
  });

  it("track-listen: google alone, the audio inline, the temperature the turn asked for", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { reason } = await import("@/lib/text/router");
    const res = await reason({ turn: "track-listen", prompt: "describe", audio: { mimeType: "audio/mpeg", bytes: new Uint8Array([9, 9]) }, temperature: 0.4 });
    expect(res.provenance).toMatchObject({ provider: "google", model: "gemini-3.8-flash", turn: "track-listen" });
    expect(sent[0]!.body.generationConfig.temperature).toBe(0.4);
  });

  it("track-listen through the cloud posture is still google alone", async () => {
    const prev = process.env.TEXT_ENV;
    process.env.TEXT_ENV = "cloud";
    try {
      vi.spyOn(console, "log").mockImplementation(() => {});
      const { reason } = await import("@/lib/text/router");
      const res = await reason({ turn: "lyric-times", prompt: "p", audio: { mimeType: "audio/mp3", bytes: new Uint8Array([1]) } });
      expect(res.provenance.provider).toBe("google");
    } finally {
      process.env.TEXT_ENV = prev;
    }
  });

  it("listen.mts is dry unless given --yes: it names what it would send and sends nothing", () => {
    const mp3 = join(dir, "x.mp3");
    writeFileSync(mp3, Buffer.alloc(2048, 1));
    const env = { ...process.env, GOOGLE_AI_API_KEY: "", GRAVITONE_STORE_PATH: join(dir, "dry.sqlite") };
    const out = execFileSync("npx", ["tsx", "pipeline/track-mirror/listen.mts", mp3, join(dir, "out.json")], { env, encoding: "utf8", shell: true });
    expect(out).toMatch(/^dry: 3 parallel reads of .*x\.mp3 \(2048 bytes/);
    expect(out).toContain("nothing sent, nothing written");
    expect(existsSync(join(dir, "out.json"))).toBe(false);
  }, 60_000);
});
