// A TRACK'S FACTS AND ITS ARCHIVE (lib/sound/trackFacts.ts, spark audio-compose-unify WP3a) over a temp sound
// store: each fact saved and cleared on a take and on a Suno clip, the door refusing over-limit values and unknown
// keys by name, a clip and the take pulled from it archived and restored as one track, a second archive keeping
// the first stamp, and an archived track absent from every listing that hides it.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-track-facts-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Result } from "@gt/domain/errors";
import { parseTrackFactsPatch } from "@gt/domain/track";

import { audioAdapter } from "../../lib/decision/v1/sources/audio.ts";
import { sunoAdapter } from "../../lib/decision/v1/sources/suno.ts";
import { closeKernel } from "../../lib/kernelStore.ts";
import { sunoFeed, takesFeed } from "../../lib/library/feeds/sound.ts";
import { songsAwaitingMaster } from "../../lib/sound/suno/backfill.ts";
import { parseClipPatch } from "../../lib/sound/suno/store.ts";
import { listSongs } from "../../lib/sound/suno/songActs.ts";
import { listTakes, parseTakePatch } from "../../lib/sound/takes.ts";
import { archiveTrack, listArchived, readTrackFacts, restoreTrack, saveTrackFacts } from "../../lib/sound/trackFacts.ts";
import type { SoundTake } from "../../lib/sound/types.ts";
import type { SunoClip } from "../../lib/suno/types.ts";

const SOUND = path.join(ROOT, "sound");
afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
};
const refused = <T>(r: Result<T>): string => (r.ok ? "accepted" : `${r.error.code}: ${r.error.message}`);

const T0 = "2026-11-20T09:00:00.000Z";
const take = (id: string, over: Partial<SoundTake> = {}): SoundTake => ({
  id, kind: "music", title: `Take ${id}`, provider: "elevenlabs", op: "compose", origin: "lab", technique: [], prompt: `a prompt for ${id}`, negative: null,
  terms: { genre: ["synthwave", "retro pop"], mood: ["wistful"], instrument: [], sfxCategory: null }, tempoBpm: null, key: null, durationS: 30, loop: null,
  file: null, peaks: null, measured: null, ratings: {}, verdict: "unjudged", reasons: [], note: null, stage: null, group: null, label: null,
  parentId: null, huntId: null, nodeId: null, songId: null, plan: null, referenceTrackId: null, promptRound: null, draftId: null, variation: null,
  editModes: null, fileName: null, projectId: null, cueId: null, createdAt: T0, judgedAt: null, finalizedAt: null, ...over,
});
const clip = (id: string, over: Partial<SunoClip> = {}): SunoClip => ({
  id, songId: `song-${id}`, url: `https://suno.com/song/song-${id}`, audioUrl: null, imageUrl: null, title: `Clip ${id}`, durationS: 180,
  origin: "library", jobId: null, model: "v6", createdAt: Date.parse(T0), verdict: "keep", prompt: { style: "dark synth, 120 bpm" }, ...over,
});

function seed(takes: readonly SoundTake[], clips: readonly SunoClip[], facts: Record<string, unknown> = {}): void {
  rmSync(SOUND, { recursive: true, force: true });
  mkdirSync(SOUND, { recursive: true });
  writeFileSync(path.join(SOUND, "takes.json"), JSON.stringify({ version: 1, takes }));
  writeFileSync(path.join(SOUND, "suno.json"), JSON.stringify({ version: 1, queue: { running: false }, proposals: [], jobs: [], clips }));
  writeFileSync(path.join(SOUND, "suno-facts.json"), JSON.stringify({ version: 1, facts }));
  mkdirSync(path.join(SOUND, "files"), { recursive: true });
  for (const t of takes) if (t.file !== null) writeFileSync(path.join(SOUND, t.file.path), "RIFF");
}
const withFile = (t: SoundTake): SoundTake => ({ ...t, file: { path: `files/${t.id}.wav`, mime: "audio/wav", bytes: 4 } });
const onDisk = () => ({
  takes: (JSON.parse(readFileSync(path.join(SOUND, "takes.json"), "utf8")) as { takes: SoundTake[] }).takes,
  clips: (JSON.parse(readFileSync(path.join(SOUND, "suno.json"), "utf8")) as { clips: SunoClip[] }).clips,
});
const factRecord = (songId: string) => ({ session: "suno-backfill", durationS: 180, measured: {}, analyzedAt: T0, sunoClipId: songId });

// The pair: a kept library clip and the take pulled from it (linked by its studio facts), plus a standalone take and clip.
const PAIR_TAKE = take("st-pulled", { provider: "suno", origin: "suno-return", prompt: "", terms: { genre: [], mood: [], instrument: [], sfxCategory: null } });
const PAIR_CLIP = clip("sc-pair", { lane: { axis: "genre", value: "synthwave" }, releaseGenre: "Electronic" });
const seedAll = () => seed([take("st-solo"), PAIR_TAKE, take("st-old", { provider: "suno", origin: "suno-return", songId: "song-sc-old" })], [PAIR_CLIP, clip("sc-solo"), clip("sc-old")], { "st-pulled": factRecord("song-sc-pair") });

beforeEach(seedAll);

describe("saveTrackFacts on a take", () => {
  it("saves each field where the take keeps it, and reads it back", async () => {
    const f = must(await saveTrackFacts({ store: "take", id: "st-solo" }, { title: "Night Drive", style: "warm tape synths", structure: "[Intro]\n[Drop]", houseGenre: "outrun", releaseGenre: "Electronic" }));
    expect(f).toEqual({ title: "Night Drive", style: "warm tape synths", structure: "[Intro]\n[Drop]", houseGenre: "outrun", releaseGenre: "Electronic" });
    const t = onDisk().takes.find((x) => x.id === "st-solo")!;
    expect([t.title, t.prompt, t.structure, t.releaseGenre]).toEqual(["Night Drive", "warm tape synths", "[Intro]\n[Drop]", "Electronic"]);
    // The house genre replaces terms.genre[0]; the rest of the bag stays.
    expect(t.terms).toEqual({ genre: ["outrun", "retro pop"], mood: ["wistful"], instrument: [], sfxCategory: null });
    expect(t.verdict).toBe("unjudged");
    expect(must(await readTrackFacts({ store: "take", id: "st-solo" }))).toEqual(f);
  });

  it("clears with null: the key is omitted, never null or empty", async () => {
    must(await saveTrackFacts({ store: "take", id: "st-solo" }, { structure: "[Verse]", releaseGenre: "Pop" }));
    const f = must(await saveTrackFacts({ store: "take", id: "st-solo" }, { style: null, structure: null, houseGenre: null, releaseGenre: null }));
    expect(f).toEqual({ title: "Take st-solo", houseGenre: "retro pop" });
    const t = onDisk().takes.find((x) => x.id === "st-solo")!;
    expect("structure" in t || "releaseGenre" in t).toBe(false);
    expect(t.prompt).toBe("");
  });
});

describe("saveTrackFacts on a clip", () => {
  it("saves each field where the clip keeps it, and clears with null", async () => {
    const f = must(await saveTrackFacts({ store: "clip", id: "sc-solo" }, { title: "Glass", style: "glassy pads", structure: "[Hook]", houseGenre: "ambient", releaseGenre: "Ambient" }));
    expect(f).toEqual({ title: "Glass", style: "glassy pads", structure: "[Hook]", houseGenre: "ambient", releaseGenre: "Ambient", ...{ sunoUrl: "https://suno.com/song/song-sc-solo", sunoUrlFixed: true } });
    const c = onDisk().clips.find((x) => x.id === "sc-solo")!;
    expect([c.title, c.prompt?.style, c.structure, c.lane, c.releaseGenre]).toEqual(["Glass", "glassy pads", "[Hook]", { axis: "genre", value: "ambient" }, "Ambient"]);
    expect(c.verdict).toBe("keep");
    const cleared = must(await saveTrackFacts({ store: "clip", id: "sc-solo" }, { style: null, structure: null, houseGenre: null, releaseGenre: null }));
    expect(cleared).toEqual({ title: "Glass", ...{ sunoUrl: "https://suno.com/song/song-sc-solo", sunoUrlFixed: true } });
    const after = onDisk().clips.find((x) => x.id === "sc-solo")!;
    expect(["lane", "releaseGenre", "structure"].filter((k) => k in after)).toEqual([]);
  });

  it("a fact saved on either side of a pair reads the same from both", async () => {
    // The pulled take holds none of its clip's facts: they read through from the clip.
    expect(must(await readTrackFacts({ store: "take", id: "st-pulled" }))).toEqual({ title: "Take st-pulled", style: "dark synth, 120 bpm", houseGenre: "synthwave", releaseGenre: "Electronic", sunoUrl: "https://suno.com/song/song-sc-pair", sunoUrlFixed: true });
    must(await saveTrackFacts({ store: "take", id: "st-pulled" }, { structure: "[Build]", houseGenre: "darksynth" }));
    expect(must(await readTrackFacts({ store: "clip", id: "sc-pair" }))).toMatchObject({ structure: "[Build]", houseGenre: "darksynth" });
    expect(onDisk().clips.find((c) => c.id === "sc-pair")?.lane).toEqual({ axis: "genre", value: "darksynth" });
  });
});

describe("the song on Suno (the owner, 2026-11-23)", () => {
  it("reads a clip's lyrics box as its structure until a person records one", async () => {
    seed([], [clip("sc-lyr", { prompt: { style: "x", lyrics: "[Intro]\nOld soul\n[Verse 1]\nCorner table" } })]);
    expect(must(await readTrackFacts({ store: "clip", id: "sc-lyr" })).structure).toBe("[Intro]\nOld soul\n[Verse 1]\nCorner table");
    must(await saveTrackFacts({ store: "clip", id: "sc-lyr" }, { structure: "[Drop]" }));
    expect(must(await readTrackFacts({ store: "clip", id: "sc-lyr" })).structure).toBe("[Drop]");
    expect(onDisk().clips[0]?.prompt?.lyrics).toBe("[Intro]\nOld soul\n[Verse 1]\nCorner table");
  });

  it("records a take's link, clears it with null, and refuses a link that is not a Suno page", async () => {
    const f = must(await saveTrackFacts({ store: "take", id: "st-solo" }, { sunoUrl: "https://suno.com/song/0d357cea-3362-4b7a-8114-7d889a4a400a" }));
    expect(f.sunoUrl).toBe("https://suno.com/song/0d357cea-3362-4b7a-8114-7d889a4a400a");
    expect(f.sunoUrlFixed).toBeUndefined();
    expect(onDisk().takes.find((t) => t.id === "st-solo")?.sunoUrl).toBe("https://suno.com/song/0d357cea-3362-4b7a-8114-7d889a4a400a");
    expect(refused(await saveTrackFacts({ store: "take", id: "st-solo" }, { sunoUrl: "https://example.com/song/abc" }))).toMatch(/^invalid: .*Suno link/);
    must(await saveTrackFacts({ store: "take", id: "st-solo" }, { sunoUrl: null }));
    expect("sunoUrl" in onDisk().takes.find((t) => t.id === "st-solo")!).toBe(false);
  });

  it("a take pulled from a clip reads the clip's page, fixed, over a link of its own", async () => {
    must(await saveTrackFacts({ store: "take", id: "st-pulled" }, { sunoUrl: "https://suno.com/s/AbCdEf12" }));
    expect(must(await readTrackFacts({ store: "take", id: "st-pulled" }))).toMatchObject({ sunoUrl: "https://suno.com/song/song-sc-pair", sunoUrlFixed: true });
  });
});

describe("the door", () => {
  it("refuses over-limit values and unknown keys by name, writing nothing", async () => {
    const before = readFileSync(path.join(SOUND, "takes.json"), "utf8");
    const ref = { store: "take", id: "st-solo" } as const;
    expect(refused(await saveTrackFacts(ref, { style: "x".repeat(1001) }))).toMatch(/^invalid: track facts: style/);
    expect(refused(await saveTrackFacts(ref, { structure: "x".repeat(5001) }))).toMatch(/^invalid: track facts: structure/);
    expect(refused(await saveTrackFacts(ref, { title: "x".repeat(81) }))).toMatch(/^invalid: track facts: title/);
    expect(refused(await saveTrackFacts(ref, { houseGenre: "x".repeat(41) }))).toMatch(/^invalid: track facts: houseGenre/);
    expect(refused(await saveTrackFacts(ref, { houseGenre: "  " }))).toMatch(/^invalid: track facts: houseGenre/);
    expect(refused(await saveTrackFacts(ref, { releaseGenre: "Synthwave" as never }))).toMatch(/^invalid: track facts: releaseGenre/);
    expect(refused(await saveTrackFacts(ref, { verdict: "kept" } as never))).toMatch(/verdict/);
    expect(refused(await saveTrackFacts({ store: "take", id: "st-none" }, { title: "x" }))).toBe("not-found: no take st-none");
    expect(refused(await saveTrackFacts({ store: "tape" as never, id: "st-solo" }, { title: "x" }))).toMatch(/^invalid: track ref: store/);
    expect(readFileSync(path.join(SOUND, "takes.json"), "utf8")).toBe(before);
    expect(parseTrackFactsPatch({ style: 5000 }).ok).toBe(false);
  });

  it("the take and clip patch parsers take the new keys and still refuse the rest by name", () => {
    expect(parseTakePatch({ prompt: "p", terms: { genre: ["a"] }, structure: "[A]", releaseGenre: "Pop", archivedAt: T0 })).toEqual({ prompt: "p", terms: { genre: ["a"] }, structure: "[A]", releaseGenre: "Pop", archivedAt: T0 });
    expect(() => parseTakePatch({ terms: { mood: ["x"] } })).toThrow("not patchable: terms.mood");
    expect(() => parseTakePatch({ origin: "agent" })).toThrow("not patchable: origin");
    expect(() => parseTakePatch({ structure: "x".repeat(5001) })).toThrow(/structure is 5001 characters/);
    expect(() => parseTakePatch({ releaseGenre: "Synthwave" })).toThrow(/unknown release genre/);
    expect(parseClipPatch({ style: null, structure: "[A]", archivedAt: null, title: "T" })).toEqual({ style: null, structure: "[A]", archivedAt: null, title: "T" });
    expect(() => parseClipPatch({ songId: "x" })).toThrow("not patchable: songId");
  });
});

describe("archive and restore", () => {
  it("round-trips: hidden from the listing, in the archived view, restored", async () => {
    const a = must(await archiveTrack({ store: "take", id: "st-solo" }, new Date("2026-11-21T10:00:00.000Z")));
    expect(a).toEqual({ archivedAt: "2026-11-21T10:00:00.000Z", refs: [{ store: "take", id: "st-solo" }] });
    expect((await listTakes()).map((t) => t.id)).not.toContain("st-solo");
    expect((await listTakes({ archived: "only" })).map((t) => t.id)).toEqual(["st-solo"]);
    expect(must(await listArchived())).toEqual([{ ref: { store: "take", id: "st-solo" }, title: "Take st-solo", archivedAt: "2026-11-21T10:00:00.000Z" }]);
    expect(must(await listArchived({ kind: "sfx" }))).toEqual([]);
    expect(onDisk().takes.find((t) => t.id === "st-solo")?.verdict).toBe("unjudged");
    expect(must(await restoreTrack({ store: "take", id: "st-solo" }))).toEqual({ refs: [{ store: "take", id: "st-solo" }] });
    expect((await listTakes()).map((t) => t.id)).toContain("st-solo");
    expect("archivedAt" in onDisk().takes.find((t) => t.id === "st-solo")!).toBe(false);
    expect(must(await listArchived())).toEqual([]);
  });

  it("archives a clip and the take pulled from it together, from either side, and lists them once", async () => {
    const at = "2026-11-21T11:00:00.000Z";
    const a = must(await archiveTrack({ store: "clip", id: "sc-pair" }, new Date(at)));
    expect(a.refs).toEqual([{ store: "take", id: "st-pulled" }, { store: "clip", id: "sc-pair" }]);
    const d = onDisk();
    expect([d.takes.find((t) => t.id === "st-pulled")?.archivedAt, d.clips.find((c) => c.id === "sc-pair")?.archivedAt]).toEqual([at, at]);
    expect(must(await listArchived()).map((x) => x.ref)).toEqual([{ store: "take", id: "st-pulled" }]);
    must(await restoreTrack({ store: "take", id: "st-pulled" }));
    const r = onDisk();
    expect([r.takes.find((t) => t.id === "st-pulled"), r.clips.find((c) => c.id === "sc-pair")].map((x) => x !== undefined && "archivedAt" in x)).toEqual([false, false]);
    // The older link: a Suno-return take carrying the clip's songId.
    expect(must(await archiveTrack({ store: "take", id: "st-old" })).refs).toEqual([{ store: "take", id: "st-old" }, { store: "clip", id: "sc-old" }]);
  });

  it("is idempotent: a second archive keeps the first stamp and writes nothing", async () => {
    must(await archiveTrack({ store: "clip", id: "sc-solo" }, new Date("2026-11-21T12:00:00.000Z")));
    const bytes = readFileSync(path.join(SOUND, "suno.json"), "utf8");
    const again = must(await archiveTrack({ store: "clip", id: "sc-solo" }, new Date("2026-11-22T12:00:00.000Z")));
    expect(again).toEqual({ archivedAt: "2026-11-21T12:00:00.000Z", refs: [{ store: "clip", id: "sc-solo" }] });
    expect(readFileSync(path.join(SOUND, "suno.json"), "utf8")).toBe(bytes);
    expect(must(await listArchived())).toEqual([{ ref: { store: "clip", id: "sc-solo" }, title: "Clip sc-solo", archivedAt: "2026-11-21T12:00:00.000Z" }]);
  });
});

describe("an archived track is absent from every listing that hides it", () => {
  const ctx = { universe: "real" } as const;
  // Each row: the listing, and the ids it shows. The pair (st-pulled + sc-pair) and an unjudged solo take/clip are archived.
  const LISTINGS: readonly (readonly [string, () => Promise<readonly string[]>])[] = [
    ["listTakes (Arrange, Rubric, Release shelf, Floor shelf, Library sound feed, CLI)", async () => (await listTakes({ fixtures: true })).map((t) => t.id)],
    ["songsAwaitingMaster (Mastering rows)", async () => (await songsAwaitingMaster()).groups.flatMap((g) => g.songs.map((s) => s.clipId)).concat((await songsAwaitingMaster()).ungenred.map((s) => s.clipId))],
    ["listSongs (the scout canvas)", async () => (await listSongs()).map((s) => s.clipId)],
    ["the Library's sound feed", async () => (await takesFeed.read(ctx)).items.map((i) => i.item.id)],
    ["the Library's Suno feed", async () => (await sunoFeed.read(ctx)).items.map((i) => i.item.id)],
    ["the Board's audio pile", async () => { const r = await audioAdapter.read({ runId: "audio/triage" }); return r.ok ? must(audioAdapter.packet(r.value)).packet.items.map((i) => i.id) : []; }],
    ["the Board's Suno pile", async () => { const r = await sunoAdapter.read({ runId: "suno/triage" }); return r.ok ? must(sunoAdapter.packet(r.value)).packet.items.map((i) => i.id) : []; }],
  ];
  const HIDDEN = ["st-pulled", "sc-pair", "st-solo", "sc-unjudged"];

  it.each(LISTINGS)("%s", async (_name, list) => {
    seed([take("st-solo"), take("st-live"), PAIR_TAKE].map(withFile), [PAIR_CLIP, clip("sc-unjudged", { verdict: null }), clip("sc-live"), clip("sc-live-unjudged", { verdict: null })], { "st-pulled": factRecord("song-sc-pair") });
    const before = await list();
    for (const ref of [{ store: "clip", id: "sc-pair" }, { store: "take", id: "st-solo" }, { store: "clip", id: "sc-unjudged" }] as const) must(await archiveTrack(ref));
    const after = await list();
    const shown = (ids: readonly string[]) => ids.filter((id) => HIDDEN.some((h) => id === h || id.endsWith(`:${h}`)));
    expect(shown(before).length, "the listing showed an archived track before it was archived").toBeGreaterThan(0);
    expect(shown(after)).toEqual([]);
    expect(after.length).toBeGreaterThan(0);
  });
});
