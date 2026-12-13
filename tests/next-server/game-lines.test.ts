// A GAME'S SPOKEN LINES (spark games WP3) - lib/games/jobs.ts askLines/confirmAsk and the game-lines producer over a temp
// kernel and a temp GAMES_STORE_DIR, through WP1's real store.
// `uncovered` prices exactly the characters sent for every voiced line without a take (tags included: the vendor bills
// them), skips and counts the lines whose role has no cast voice; a dry confirm lands silent stand-ins; `line` adds a
// second take beside the first. Live over a FAKE fetch (a stand-in, not a vendor call): the REAL speakWithVoice sends the
// line whole, in the role's voice, as eleven_v3. No vendor is reached.

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-game-lines-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { DEFAULT_VOICE } from "@gt/catalog/partOptions";
import type { Game, Line, Screen } from "@gt/domain/game";
import { lineHash } from "@gt/domain/gameText";
import { blobStore } from "@gt/kernel/blob";
import { closeProcessKernel, processKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";

import { askLines, confirmAsk, readGameNow } from "../../lib/games/jobs.ts";
import { readGame } from "../../lib/games/store.ts";
import { takeIsStale } from "../../lib/games/takes.ts";
import { blobRootOf } from "../../lib/kernelProcess.ts";
import { speechSeed } from "../../lib/music/outputFormat.ts";
import { billedChars, driveLines, voiceFor } from "../../lib/producers/gameLines.ts";

const AT = "2026-11-22T10:00:00.000Z";
const MARA_VOICE = "MaraVoice0123456789x";
const line = (id: string, roleId: string, text: string, direction?: string): Line => ({ id, roleId, text, takes: [], ...(direction === undefined ? {} : { direction }) });

const SCREENS: Screen[] = [
  { id: "s-1", title: "Dock", happens: "Rain on the dock.", locationId: "dock", roleIds: ["mara", "tom"], lines: [line("l-1", "narrator", "The last ferry left an hour ago."), line("l-2", "mara", "Then we wait.", "whispering"), line("l-3", "tom", "Not here we don't.")], choices: [{ id: "c-1", label: "Go in", to: "s-2" }] },
  { id: "s-2", title: "House", happens: "The stove.", locationId: "dock", roleIds: ["mara"], lines: [line("l-1", "mara", "Who keeps a fire for nobody?"), line("l-2", "tom", "I do.")], choices: [], ending: { kind: "neutral", name: "Dawn" } },
];

function game(slug: string): Game {
  return {
    slug,
    title: "The Ferry House",
    concepts: [{ id: "c-1", title: "The Ferry House", premise: "A storm strands strangers.", look: "gouache", roles: [{ name: "Mara", card: "Mara Venn, 34" }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [
      { id: "mara", name: "Mara", card: "Mara Venn, 34", voiceId: MARA_VOICE },
      { id: "tom", name: "Tom", card: "Tom Ash, 51" },
    ],
    locations: [{ id: "dock", name: "Dock", card: "A dock" }],
    screens: SCREENS,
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

beforeAll(() => {
  store = must(processKernel(path.join(ROOT, "kernel.sqlite"))).store;
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env["ELEVENLABS_API_KEY"];
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("askLines and its dry confirm", () => {
  it("prices the characters sent for every voiced line without a take, and counts the voiceless ones", () => {
    seed(game("ferry"));
    const ask = must(askLines("ferry", { kind: "uncovered" }, { store }));
    const voiced = [SCREENS[0]?.lines[0], SCREENS[0]?.lines[1], SCREENS[1]?.lines[0]] as Line[];
    const chars = voiced.reduce((n, l) => n + billedChars(l), 0);
    // The direction is billed as its tag: "[whispering] Then we wait."
    expect(billedChars(voiced[1] as Line)).toBe("[whispering] Then we wait.".length);
    expect(chars).toBe("The last ferry left an hour ago.".length + "[whispering] Then we wait.".length + "Who keeps a fire for nobody?".length);
    expect(ask).toMatchObject({ producer: "game-lines", units: chars, usd: null });
    expect(ask.what).toContain(`3 lines, ${chars} characters in cast voices on ElevenLabs v3, unpriced (`);
    expect(ask.what).toMatch(/; 2 lines skipped: no cast voice for their roles$/);
  });

  it("confirm dry appends a silent stand-in take to every voiced line, the narrator in the narration voice", async () => {
    const ask = must(askLines("ferry", { kind: "uncovered" }, { store }));
    const c = must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }));
    if (c.kind !== "launched") throw new Error("stale");
    const report = must(await driveLines(store, c.jobIds[0] as string, { dryOnly: true }));
    expect(report.outcome, report.reason ?? report.job?.error?.message).toBe("done");
    const g = await readGame("ferry");
    const takes = g.screens.flatMap((s) => s.lines.map((l) => [`${s.id}/${l.id}`, l.takes.map((t) => t.voiceId)]));
    expect(takes).toEqual([
      ["s-1/l-1", [DEFAULT_VOICE.voiceId]],
      ["s-1/l-2", [MARA_VOICE]],
      ["s-1/l-3", []],
      ["s-2/l-1", [MARA_VOICE]],
      ["s-2/l-2", []],
    ]);
    const t = g.screens[0]?.lines[1]?.takes[0];
    expect(t?.chars).toBe("[whispering] Then we wait.".length);
    expect(existsSync(must(blobStore(blobRootOf(store)).pathOf({ sha256: t?.blobSha ?? "", bytes: 0, mime: "audio/wav" })))).toBe(true);
    expect(t).toMatchObject({ dry: true, textHash: lineHash(SCREENS[0]?.lines[1] as Line) });
    // Silence is no recording: the same three lines are still to be spoken, on a new receipt.
    const again = must(askLines("ferry", { kind: "uncovered" }, { store }));
    expect([again.units, again.receiptId === ask.receiptId]).toEqual([ask.units, false]);
  });

  it("`line` adds a second take without removing the first; a voiceless role's line is refused", async () => {
    const before = (await readGame("ferry")).screens[0]?.lines[1]?.takes ?? [];
    const ask = must(askLines("ferry", { kind: "line", screenId: "s-1", lineId: "l-2" }, { store }));
    expect(ask.units).toBe("[whispering] Then we wait.".length);
    const c = must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }));
    if (c.kind !== "launched") throw new Error("stale");
    must(await driveLines(store, c.jobIds[0] as string, { dryOnly: true }));
    const after = (await readGame("ferry")).screens[0]?.lines[1]?.takes ?? [];
    expect(after).toHaveLength(2);
    expect(after[0]).toEqual(before[0]);
    const refused = askLines("ferry", { kind: "line", screenId: "s-1", lineId: "l-3" }, { store });
    expect(refused.ok ? "priced" : refused.error.message).toBe("s-1/l-3 is spoken by tom, who has no cast voice yet");
  });

  it("a line edited after its receipt is not spoken from the new words: the confirm is stale", () => {
    const g = game("ferry-edit");
    seed(g);
    const ask = must(askLines("ferry-edit", { kind: "line", screenId: "s-2", lineId: "l-1" }, { store }));
    seed({ ...g, screens: g.screens.map((s) => (s.id === "s-2" ? { ...s, lines: s.lines.map((l) => (l.id === "l-1" ? { ...l, text: "Who keeps a fire burning for nobody at all?" } : l)) } : s)) });
    const c = must(confirmAsk(ask.receiptId, "dry", { store, dryOnly: true }));
    expect(c.kind).toBe("stale");
    if (c.kind === "stale") expect(c.fresh.units).toBe("Who keeps a fire burning for nobody at all?".length);
  });
});

describe("a dry voice", () => {
  it("is no casting: its role's lines are skipped, so no live job carries a voice the vendor refuses", () => {
    const g = game("ferry-dry-voice");
    seed({ ...g, roles: g.roles.map((r) => (r.id === "mara" ? { ...r, voiceId: "dry-voice-voice-1", voiceDry: true as const } : r)) });
    const ask = must(askLines("ferry-dry-voice", { kind: "uncovered" }, { store }));
    expect(ask.units).toBe("The last ferry left an hour ago.".length);
    expect(ask.what).toMatch(/; 4 lines skipped: no cast voice for their roles$/);
  });
});

describe("live over a fake fetch (a stand-in, not a vendor call)", () => {
  it("speaks a line that holds only a dry take, and then finds nothing left", async () => {
    const g = game("ferry-after-dry");
    seed({ ...g, screens: g.screens.slice(0, 1).map((s) => ({ ...s, choices: [], lines: s.lines.slice(1, 2).map((l) => ({ ...l, takes: [{ id: "t-dry", blobSha: "a".repeat(64), voiceId: MARA_VOICE, chars: 26, at: AT, dry: true as const }] })) })) });
    process.env["ELEVENLABS_API_KEY"] = "test-key-not-real";
    vi.stubGlobal("fetch", async (_i: string | URL | Request, init?: RequestInit) => (init?.method === "GET" ? new Response(JSON.stringify({ character_count: 1000 }), { status: 200 }) : new Response(new Uint8Array(800).fill(7), { status: 200 })));
    const c = must(confirmAsk(must(askLines("ferry-after-dry", { kind: "uncovered" }, { store })).receiptId, "live", { store, dryOnly: false }));
    if (c.kind !== "launched") throw new Error("stale");
    expect(must(await driveLines(store, c.jobIds[0] as string, { dryOnly: false })).outcome).toBe("done");
    expect((await readGame("ferry-after-dry")).screens[0]?.lines[0]?.takes.map((t) => t.dry)).toEqual([true, undefined]);
    const left = askLines("ferry-after-dry", { kind: "uncovered" }, { store });
    expect(left.ok ? "priced" : left.error.message).toBe("ferry-after-dry: no line to voice");
  });

  it("speakWithVoice sends the line whole, tags first, in the role's voice as eleven_v3; the take lands", async () => {
    seed(game("ferry-live"));
    process.env["ELEVENLABS_API_KEY"] = "test-key-not-real";
    const posts: { url: string; body: { text: string; model_id: string } }[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "GET") return new Response(JSON.stringify({ character_count: 1000 }), { status: 200 });
      posts.push({ url, body: JSON.parse(String(init?.body)) as { text: string; model_id: string } });
      return new Response(new Uint8Array(800).fill(7), { status: 200, headers: { "character-cost": "26" } });
    });
    const ask = must(askLines("ferry-live", { kind: "line", screenId: "s-1", lineId: "l-2" }, { store }));
    const c = must(confirmAsk(ask.receiptId, "live", { store, dryOnly: false }));
    if (c.kind !== "launched") throw new Error("stale");
    const report = must(await driveLines(store, c.jobIds[0] as string, { dryOnly: false }));
    expect(report.outcome, report.reason ?? report.job?.error?.message).toBe("done");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.url).toContain(`/v1/text-to-speech/${MARA_VOICE}?`);
    expect(posts[0]?.body).toEqual({ text: "[whispering] Then we wait.", model_id: "eleven_v3", seed: speechSeed(MARA_VOICE, "[whispering] Then we wait.") });
    const take = (await readGame("ferry-live")).screens[0]?.lines[1]?.takes[0];
    expect(take).toMatchObject({ voiceId: MARA_VOICE, chars: 26 });
    if (take === undefined) throw new Error("no take");
    expect("dry" in take).toBe(false);
    // An edit that keeps the length is another line; a take made before the hash is still read by its count.
    expect(takeIsStale({ text: "Then we wait.", direction: "whispering" }, take)).toBe(false);
    expect(takeIsStale({ text: "Then we sail.", direction: "whispering" }, take)).toBe(true);
    const { textHash: _h, ...old } = take;
    expect(takeIsStale({ text: "Then we sail.", direction: "whispering" }, old)).toBe(false);
    expect(takeIsStale({ text: "Then we go.", direction: "whispering" }, old)).toBe(true);
  });

  it("speaks each line on the engine and settings its voice was cast on: a v4 role, a cast narrator, and an old role on v3", async () => {
    const g = game("ferry-engines");
    const V4 = { model: "eleven_v4", settings: { stability: 0.45, similarity: 0.8 } };
    seed({ ...g, narrator: { voiceId: "NarratorVoice001", voice: { source: "library", name: "Odile", ...V4 } }, roles: g.roles.map((r) => (r.id === "tom" ? { ...r, voiceId: "TomVoice00000001", voice: { source: "library" as const, name: "Gideon", ...V4 } } : r)) });
    process.env["ELEVENLABS_API_KEY"] = "test-key-not-real";
    const sent = new Map<string, Record<string, unknown>>();
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "GET") return new Response(JSON.stringify({ character_count: 1000 }), { status: 200 });
      sent.set(/text-to-speech\/(\w+)/.exec(String(input))?.[1] ?? "", JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(new Uint8Array(800).fill(7), { status: 200, headers: { "character-cost": "26" } });
    });
    const ask = must(askLines("ferry-engines", { kind: "uncovered", screenIds: ["s-1"] }, { store }));
    expect(ask.what).toContain("in cast voices on ElevenLabs v3 and v4, unpriced (");
    const c = must(confirmAsk(ask.receiptId, "live", { store, dryOnly: false }));
    if (c.kind !== "launched") throw new Error("stale");
    expect(must(await driveLines(store, c.jobIds[0] as string, { dryOnly: false })).outcome).toBe("done");
    const settings = { stability: 0.45, similarity_boost: 0.8 };
    expect(sent.get("NarratorVoice001")).toEqual({ text: "The last ferry left an hour ago.", model_id: "eleven_v4", voice_settings: settings, seed: speechSeed("NarratorVoice001", "The last ferry left an hour ago.") });
    expect(sent.get("TomVoice00000001")).toEqual({ text: "Not here we don't.", model_id: "eleven_v4", voice_settings: settings, seed: speechSeed("TomVoice00000001", "Not here we don't.") });
    expect(sent.get(MARA_VOICE)).toEqual({ text: "[whispering] Then we wait.", model_id: "eleven_v3", seed: speechSeed(MARA_VOICE, "[whispering] Then we wait.") });
    const takes = (await readGame("ferry-engines")).screens[0]?.lines.map((l) => l.takes[0]);
    expect(takes?.map((t) => [t?.voiceId, t?.model, t?.settings])).toEqual([["NarratorVoice001", "eleven_v4", V4.settings], [MARA_VOICE, "eleven_v3", undefined], ["TomVoice00000001", "eleven_v4", V4.settings]]);
  });

  it("a narrator in a dry stand-in voice is not cast: the catalog's narration voice still speaks", () => {
    const g = game("ferry-dry-narrator");
    seed({ ...g, narrator: { voiceId: "dry-voice-r1-v4-p1", voice: { source: "designed", name: "n", model: "eleven_v4" }, voiceDry: true } });
    expect(voiceFor(must(readGameNow("ferry-dry-narrator")), "narrator")).toEqual({ voiceId: DEFAULT_VOICE.voiceId, model: "eleven_v3" });
  });
});
