// THE SONG DOORS (spark song-genre-and-mp3): lib/sound/suno/songActs.ts lists kept Suno songs waiting at Mastering
// as flat rows with their house genre and lyrics, sets both genres in one write (a kept clip only), and attaches a
// local audio file as the song's take through the same measure-and-file step a pulled mp3 takes - refused off a
// local machine, for a missing file, a wrong extension, and a song that already has its take. A kept clip's style
// is a lane example for the next Suno turn (lib/sound/suno/propose.ts laneExamples).
//
// The sound store and the kernel are temp files; the sidecar is a stated analysis; the text turn is captured.
// No Suno call, no spend.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-suno-song-acts-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "sound-ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

const dep = vi.hoisted(() => ({ local: true }));
vi.mock("../../lib/deployment.ts", async (original) => ({ ...(await original<typeof import("../../lib/deployment.ts")>()), canSpawnLocalBinaries: () => dep.local }));

const filedCalls = vi.hoisted(() => [] as { name: string; from: unknown }[]);
vi.mock("../../lib/sound/suno/measure.ts", async (original) => {
  const m = await original<typeof import("../../lib/sound/suno/measure.ts")>();
  const analysis = {
    durationS: 200,
    analysisRate: 22050,
    tempo: { bpm: 84, trackerBpm: 84, alt: [168], beats: 280, method: "test" },
    key: { name: "A minor", strength: 0.5, correlation: 0.9, runnerUp: { name: "C major", correlation: 0.8 }, method: "test" },
    measure: { integratedLufs: -11, truePeakDb: -1, lra: 6, clippedSamples: 0, leadSilenceS: 0, tailSilenceS: 0.2, durationS: 200 },
  };
  return {
    ...m,
    measureAndFile: (file: { name: string }, from: unknown) => {
      filedCalls.push({ name: file.name, from });
      return m.measureAndFile(file as never, from as never, async () => ({ ok: true as const, value: analysis }));
    },
  };
});

const { attachSongFile, listSongs, setSongGenre } = await import("../../lib/sound/suno/songActs.ts");
const { withSuno, readSuno } = await import("../../lib/sound/suno/store.ts");
const { proposeSuno } = await import("../../lib/sound/suno/propose.ts");

const FILES = mkdtempSync(path.join(os.tmpdir(), "gt-suno-song-files-"));
afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true });
  rmSync(FILES, { recursive: true, force: true });
});

const SONG_A = "0089b88d-03ce-4e4e-8f5e-53baca264cea";
const SONG_B = "d34653f4-b2f0-4429-96e5-0233a31635f4";
const SONG_C = "02437460-df76-41da-80a0-2f9c9864ba43";

const libClip = (id: string, songId: string, title: string, createdAt: number, extra: Record<string, unknown>) => ({
  id, origin: "library" as const, jobId: null, songId, url: `https://suno.com/song/${songId}`, audioUrl: null, imageUrl: null, title, durationS: 200, model: "v6", createdAt, verdict: "keep" as const, ...extra,
});

await withSuno((f) => {
  f.clips.push(
    libClip("sc-000000000a", SONG_A, "Metallic Ticks", 3, { prompt: { title: "Metallic Ticks", style: "trip-hop, dusty breaks, muted rhodes", lyrics: "[Verse]\nsalt in the reel" }, lane: { axis: "genre", value: "Trip-Hop" }, releaseGenre: "Electronic" }),
    libClip("sc-000000000b", SONG_B, "Pressure Gauge", 2, { prompt: { title: "Pressure Gauge", style: "neurofunk, reese bass" }, lane: { axis: "genre", value: "Neurofunk" } }),
    libClip("sc-000000000c", SONG_C, "Unjudged", 1, { verdict: null, prompt: { title: "Unjudged", style: "x" } }),
  );
});

const mp3 = (name: string): string => {
  const p = path.join(FILES, name);
  writeFileSync(p, new Uint8Array([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]));
  return p;
};

describe("song doors", () => {
  it("lists kept songs flat with their genre and lyrics; an unjudged clip is not a song", async () => {
    const rows = await listSongs();
    expect(rows.map((r) => [r.title, r.genre])).toEqual([
      ["Pressure Gauge", "Neurofunk"],
      ["Metallic Ticks", "Trip-Hop"],
    ]);
    expect(rows[1]).toMatchObject({ lyrics: "[Verse]\nsalt in the reel", releaseGenre: "Electronic", takeId: null });
    expect("lyrics" in rows[0]!).toBe(false);
  });

  it("a genre edit round-trips, regroups and writes the release genre", async () => {
    const r = await setSongGenre({ clipId: "sc-000000000b", genre: "  Trip-Hop ", releaseGenre: "Hip Hop/Rap" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ clipId: "sc-000000000b", genre: "Trip-Hop", releaseGenre: "Hip Hop/Rap" });
    const clip = (await readSuno()).clips.find((c) => c.id === "sc-000000000b")!;
    expect(clip.lane).toEqual({ axis: "genre", value: "Trip-Hop" });
    expect(clip.releaseGenre).toBe("Hip Hop/Rap");
    expect((await listSongs()).map((s) => s.genre)).toEqual(["Trip-Hop", "Trip-Hop"]);
  });

  it("refuses a clip that is not kept", async () => {
    const r = await setSongGenre({ clipId: "sc-000000000c", genre: "Trip-Hop", releaseGenre: "Electronic" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ code: "conflict", message: '"Unjudged" is not a kept song' });
    expect((await readSuno()).clips.find((c) => c.id === "sc-000000000c")!.lane).toBeUndefined();
  });

  it("attaches a local mp3 through measure-and-file, linked to the Suno song; a second attach is refused", async () => {
    const file = mp3("ticks.MP3");
    const r = await attachSongFile({ clipId: "sc-000000000a", path: file });
    expect(r.ok).toBe(true);
    expect(filedCalls).toEqual([{ name: "Metallic Ticks.mp3", from: { session: "suno-backfill", sunoClipId: SONG_A } }]);
    const takeId = r.ok ? r.value.takeId : null;
    expect(takeId).toMatch(/^st-/);
    expect((await listSongs()).find((s) => s.clipId === "sc-000000000a")!.takeId).toBe(takeId);

    const again = await attachSongFile({ clipId: "sc-000000000a", path: file });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toMatchObject({ code: "conflict", message: `already attached: take ${takeId}` });
    expect(filedCalls).toHaveLength(1);
  });

  it("refuses off a local machine, a missing file and a .txt, each with its reason", async () => {
    dep.local = false;
    const off = await attachSongFile({ clipId: "sc-000000000b", path: mp3("gauge.mp3") });
    dep.local = true;
    expect(off.ok).toBe(false);
    if (!off.ok) expect(off.error.code).toBe("refused");
    if (!off.ok) expect(off.error.message).toContain("this machine's disk");

    const missing = await attachSongFile({ clipId: "sc-000000000b", path: path.join(FILES, "nowhere.mp3") });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toMatchObject({ code: "not-found", message: `no file at ${path.join(FILES, "nowhere.mp3")}` });

    const txt = path.join(FILES, "notes.txt");
    writeFileSync(txt, "hello");
    const wrong = await attachSongFile({ clipId: "sc-000000000b", path: txt });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.error).toMatchObject({ code: "invalid", message: "notes.txt is not an mp3, wav or flac file" });
    expect(filedCalls).toHaveLength(1);
  });

  it("a kept clip's style is an example for the lane's next Suno turn", async () => {
    const prompts: string[] = [];
    await proposeSuno({ lane: { axis: "genre", value: "Trip-Hop" }, count: 1 }, async (req) => {
      prompts.push(req.prompt);
      return { json: { proposals: [{ style: "x", title: "t" }] } } as never;
    });
    expect(prompts[0]).toContain("- trip-hop, dusty breaks, muted rhodes");
    expect(prompts[0]).toContain("- neurofunk, reese bass");
  });
});
