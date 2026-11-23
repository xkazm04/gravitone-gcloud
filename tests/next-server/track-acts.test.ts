// A TRACK'S EDIT, DELETE AND REMAKE ON EVERY LIST (spark audio-compose-unify WP3b): the input doors of the audio desk's
// track acts and the canvas port's song acts; the house genres a live track carries and the take a remake carries
// (lib/sound/trackFacts.ts listHouseGenres, trackTakeId) over a temp sound store; the remake's address and the words
// of its one seeded turn, held to a turn's 2000; and the canvas fixture side's song facts, save, Delete and Undo.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-track-acts-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Result } from "@gt/domain/errors";

import { archivedIn, REFS_MAX, saveTrackFactsIn, trackFactsIn, trackRefsIn } from "../../app/(studio)/audio/_audio/trackInputs.ts";
import { CUT_MARK, remakeSeed, remakeText, TURN_TEXT_MAX } from "../../app/(studio)/audio/studio/_host/remakeText.ts";
import { parseStudioUrl, remakeHref, studioHref } from "../../app/(studio)/audio/studio/url.ts";
import { fixtureSongs } from "../../app/(studio)/scout/canvas/_port/fixtureSongs.ts";
import { songIn, songSaveIn } from "../../app/(studio)/scout/canvas/_port/inputs.ts";
import { archiveTrack, listHouseGenres, trackTakeId } from "../../lib/sound/trackFacts.ts";
import type { SoundTake } from "../../lib/sound/types.ts";
import type { SunoClip } from "../../lib/suno/types.ts";

const SOUND = path.join(ROOT, "sound");
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
};

const T0 = "2026-11-20T09:00:00.000Z";
const take = (id: string, genre: readonly string[], over: Partial<SoundTake> = {}): SoundTake => ({
  id, kind: "music", title: `Take ${id}`, provider: "elevenlabs", op: "compose", origin: "lab", technique: [], prompt: "", negative: null,
  terms: { genre: [...genre], mood: [], instrument: [], sfxCategory: null }, tempoBpm: null, key: null, durationS: 30, loop: null,
  file: null, peaks: null, measured: null, ratings: {}, verdict: "kept", reasons: [], note: null, stage: null, group: null, label: null,
  parentId: null, huntId: null, nodeId: null, songId: null, plan: null, referenceTrackId: null, promptRound: null, draftId: null, variation: null,
  editModes: null, fileName: null, projectId: null, cueId: null, createdAt: T0, judgedAt: null, finalizedAt: null, ...over,
});
const clip = (id: string, over: Partial<SunoClip> = {}): SunoClip => ({
  id, songId: `song-${id}`, url: `https://suno.com/song/song-${id}`, audioUrl: null, imageUrl: null, title: `Clip ${id}`, durationS: 180,
  origin: "library", jobId: null, model: "v6", createdAt: Date.parse(T0), verdict: "keep", prompt: { style: "dark synth" }, ...over,
});

beforeEach(() => {
  rmSync(SOUND, { recursive: true, force: true });
  mkdirSync(SOUND, { recursive: true });
  const takes = [take("st-a", ["synthwave", "retro"]), take("st-b", ["ambient"]), take("st-gone", ["doom"]), take("st-pulled", [], { provider: "suno", origin: "suno-return" })];
  const clips = [clip("sc-pair", { lane: { axis: "genre", value: "Trip-Hop" } }), clip("sc-mood", { lane: { axis: "mood", value: "dark" } }), clip("sc-alone")];
  writeFileSync(path.join(SOUND, "takes.json"), JSON.stringify({ version: 1, takes }));
  writeFileSync(path.join(SOUND, "suno.json"), JSON.stringify({ version: 1, queue: { running: false }, proposals: [], jobs: [], clips }));
  writeFileSync(path.join(SOUND, "suno-facts.json"), JSON.stringify({ version: 1, facts: { "st-pulled": { session: "suno-backfill", durationS: 180, measured: {}, analyzedAt: T0, sunoClipId: "song-sc-pair" } } }));
});

describe("the audio desk's track act doors", () => {
  it("take a ref as the store holds it, and refuse any other", () => {
    expect(trackFactsIn.safeParse({ ref: { store: "take", id: "st-a" } }).success).toBe(true);
    expect(trackFactsIn.safeParse({ ref: { store: "clip", id: "sc-pair" } }).success).toBe(true);
    expect(trackFactsIn.safeParse({ ref: { store: "song", id: "st-a" } }).success).toBe(false);
    expect(trackFactsIn.safeParse({ ref: { store: "take", id: "../etc" } }).success).toBe(false);
    expect(trackFactsIn.safeParse({ ref: { store: "take", id: "st-a", extra: 1 } }).success).toBe(false);
  });

  it("pass a patch as a shape only: saveTrackFacts's own door judges its keys and limits", () => {
    expect(saveTrackFactsIn.safeParse({ ref: { store: "take", id: "st-a" }, patch: { style: "x", houseGenre: null } }).success).toBe(true);
    expect(saveTrackFactsIn.safeParse({ ref: { store: "take", id: "st-a" }, patch: "style" }).success).toBe(false);
    expect(saveTrackFactsIn.safeParse({ ref: { store: "take", id: "st-a" } }).success).toBe(false);
  });

  it("hide 1 to REFS_MAX refs in one Delete, and list the archived by kind", () => {
    const ref = { store: "take", id: "st-a" };
    expect(trackRefsIn.safeParse({ refs: [ref] }).success).toBe(true);
    expect(trackRefsIn.safeParse({ refs: [] }).success).toBe(false);
    expect(trackRefsIn.safeParse({ refs: Array.from({ length: REFS_MAX + 1 }, () => ref) }).success).toBe(false);
    expect(archivedIn.safeParse({}).success).toBe(true);
    expect(archivedIn.safeParse({ kind: "sfx" }).success).toBe(true);
    expect(archivedIn.safeParse({ kind: "speech" }).success).toBe(false);
  });
});

describe("the canvas port's song act doors", () => {
  it("take a Suno clip id and a patch's shape", () => {
    expect(songIn.safeParse({ clipId: "sc-f000000001" }).success).toBe(true);
    expect(songIn.safeParse({ clipId: "st-a" }).success).toBe(false);
    expect(songSaveIn.safeParse({ clipId: "sc-f000000001", patch: { title: "x" } }).success).toBe(true);
    expect(songSaveIn.safeParse({ clipId: "sc-f000000001", patch: null }).success).toBe(false);
  });
});

describe("what the modal offers and what a remake carries", () => {
  it("lists every live track's house genre once, in name order: a take's first term, a clip's genre lane", async () => {
    expect(must(await listHouseGenres())).toEqual(["ambient", "doom", "synthwave", "Trip-Hop"]);
    must(await archiveTrack({ store: "take", id: "st-gone" }));
    expect(must(await listHouseGenres())).toEqual(["ambient", "synthwave", "Trip-Hop"]);
  });

  it("finds the take a track plays from: its own, the clip's pulled take, or none", async () => {
    expect(must(await trackTakeId({ store: "take", id: "st-a" }))).toBe("st-a");
    expect(must(await trackTakeId({ store: "clip", id: "sc-pair" }))).toBe("st-pulled");
    expect(must(await trackTakeId({ store: "clip", id: "sc-alone" }))).toBeNull();
    expect((await trackTakeId({ store: "clip", id: "sc-none" })).ok).toBe(false);
  });
});

describe("the remake's address and its one turn", () => {
  it("goes to compose with the ref, and the next studio address drops it", () => {
    const href = remakeHref({ store: "clip", id: "sc-pair" });
    expect(href).toBe("/audio?s=compose&remake=clip%3Asc-pair");
    const u = parseStudioUrl({ s: "compose", remake: "clip:sc-pair" });
    expect(u.remake).toEqual({ store: "clip", id: "sc-pair" });
    expect(studioHref({ ...u, session: "s-1" })).not.toContain("remake");
    expect(parseStudioUrl({ remake: "song:x" }).remake).toBeUndefined();
    expect("remake" in parseStudioUrl({ s: "compose" })).toBe(false);
  });

  it("says the track's title, style, structure and genres, and carries its take", () => {
    const f = { title: "Night Drive", style: "warm tape synths", structure: "[Intro]\n[Drop]", houseGenre: "synthwave", releaseGenre: "Electronic" } as const;
    expect(remakeText(f)).toBe("Remake Night Drive with: style warm tape synths, structure [Intro]\n[Drop], synthwave / Electronic");
    expect(remakeSeed(f, "st-a")).toEqual({ text: remakeText(f), takeId: "st-a" });
    expect(remakeSeed({ title: "Bare" }, null)).toEqual({ text: "Remake Bare" });
    expect(remakeText({ title: "G", releaseGenre: "Pop" })).toBe("Remake G with: Pop");
  });

  it("fits a turn's 2000 by cutting the structure's end first, then the style's, and marks the cut", () => {
    const f = { title: "Long", style: "s".repeat(1000), structure: "x".repeat(5000), houseGenre: "ambient" };
    const t = remakeText(f);
    expect(t.length).toBeLessThanOrEqual(TURN_TEXT_MAX);
    expect(t).toContain(`s`.repeat(1000));
    expect(t).toContain(`x${CUT_MARK}`);
    expect(t.endsWith(", ambient")).toBe(true);
    const tight = remakeText(f, 400);
    expect(tight.length).toBeLessThanOrEqual(400);
    expect(tight).toContain(CUT_MARK);
  });
});

describe("the canvas fixture side's song acts", () => {
  const ID = "sc-f000000002";

  it("reads a song as a track, saves a patch through the domain door, and refuses an unknown key", async () => {
    const read = must(await fixtureSongs.songFacts({ clipId: ID }));
    expect(read.facts).toMatchObject({ title: "Low Tide Radio", houseGenre: "Trip-Hop", releaseGenre: "Electronic" });
    expect(read.houseGenres).toEqual(["Cinematic Score", "Neurofunk", "Trip-Hop"]);
    const saved = must(await fixtureSongs.songSave({ clipId: ID, patch: { structure: "[Verse]", houseGenre: "Dub" } }));
    expect(saved.facts).toMatchObject({ structure: "[Verse]", houseGenre: "Dub" });
    expect(saved.song?.genre).toBe("Dub");
    const bad = await fixtureSongs.songSave({ clipId: ID, patch: { mood: "x" } as never });
    expect(bad.ok).toBe(false);
  });

  it("hides a Delete from the songs, and its Undo brings it back", async () => {
    must(await fixtureSongs.songArchive({ clipId: ID }));
    expect(must(await fixtureSongs.songs()).some((s) => s.clipId === ID)).toBe(false);
    must(await fixtureSongs.songRestore({ clipId: ID }));
    expect(must(await fixtureSongs.songs()).some((s) => s.clipId === ID)).toBe(true);
  });
});
