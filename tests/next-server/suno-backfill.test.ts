// LIKED SUNO SONGS BACKFILLED TO "WAITING AT MASTERING" (spark suno-backfill): lib/sound/suno/backfill.ts
// files a reviewed manifest into suno.json (kept, genre lane, tags, brief), idempotent by song id, never
// overturning a drop; songsAwaitingMaster groups kept clips by genre and leaves out a mastered one.
// The sound store is a temp dir; no Suno call, no bytes, no receipt.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-suno-backfill-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "sound-ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return path.join(dir, "sound");
});

const { applyBackfill, parseBackfillManifest, planBackfill, songsAwaitingMaster } = await import("../../lib/sound/suno/backfill.ts");
const { readSuno, withSuno } = await import("../../lib/sound/suno/store.ts");

const A = "0089b88d-03ce-4e4e-8f5e-53baca264cea";
const B = "d34653f4-b2f0-4429-96e5-0233a31635f4";
const C = "02437460-df76-41da-80a0-2f9c9864ba43";

const song = (songId: string, title: string, genre: string, at: string, extra: Record<string, unknown> = {}) => ({
  releaseGenre: genre === "Cinematic Score" ? "Soundtrack" : "Electronic",
  songId,
  title,
  createdAt: at,
  durationS: 160,
  model: "v6",
  style: `${title} style`,
  description: `${title} brief`,
  lyrics: "",
  negativeStyle: null,
  imageUrl: null,
  genre,
  tags: ["big beat"],
  ...extra,
});

const manifest = (songs: unknown[]) => {
  const r = parseBackfillManifest({ version: 1, songs });
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe("suno backfill", () => {
  it("refuses a release genre outside the list and a duplicate song, naming the row", () => {
    const bad = parseBackfillManifest({ version: 1, songs: [song(A, "Metallic Ticks", "Trip-Hop", "2026-11-19T23:55:46.965Z", { releaseGenre: "Breakbeat" })] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain("songs.0.releaseGenre");
    const twice = parseBackfillManifest({ version: 1, songs: [song(A, "X", "Electronic", "2026-11-19T00:00:00Z"), song(A, "X", "Electronic", "2026-11-19T00:00:00Z")] });
    expect(twice.ok).toBe(false);
  });

  it("plans without writing, files kept clips on genre lanes, and a re-run changes nothing", async () => {
    // A song the library import already brought in, unjudged: updated, not added twice.
    await withSuno((f) => {
      f.clips.push({ id: "sc-0000000001", origin: "library", jobId: null, songId: C, url: `https://suno.com/song/${C}`, audioUrl: null, imageUrl: null, title: "Acid Chase", durationS: 209, model: "v6", createdAt: 1, verdict: null, prompt: { title: "Acid Chase", style: "kept style" } });
    });
    const m = manifest([
      song(A, "Metallic Ticks", "Cinematic Score", "2026-11-19T23:55:46.965Z", { tags: [] }),
      song(B, "Final Hit", "Big Beat & Breakbeat", "2026-11-19T23:29:41.363Z", { lyrics: "[Instrumental]" }),
      song(C, "Acid Chase", "Big Beat & Breakbeat", "2026-11-19T23:28:47.183Z"),
    ]);
    const dry = await planBackfill(m);
    expect(dry).toMatchObject({ add: ["Final Hit", "Metallic Ticks"], update: ["Acid Chase"] });
    expect((await readSuno()).clips).toHaveLength(1);

    await applyBackfill(m);
    const clips = (await readSuno()).clips;
    expect(clips).toHaveLength(3);
    for (const c of clips) expect(c.verdict).toBe("keep");
    const chase = clips.find((c) => c.songId === C)!;
    expect(chase.id).toBe("sc-0000000001");
    expect(chase.prompt?.style).toBe("kept style");
    expect(chase.lane).toEqual({ axis: "genre", value: "Big Beat & Breakbeat" });
    expect(chase.releaseGenre).toBe("Electronic");
    expect(chase.brief).toBe("Acid Chase brief");
    const ticks = clips.find((c) => c.songId === A)!;
    expect("tags" in ticks).toBe(false);
    expect(clips.find((c) => c.songId === B)!.prompt?.lyrics).toBe("[Instrumental]");

    expect(await applyBackfill(m)).toMatchObject({ add: [], update: [], unchanged: ["Acid Chase", "Final Hit", "Metallic Ticks"] });
  });

  it("never overturns a drop", async () => {
    await withSuno((f) => {
      f.clips.find((c) => c.songId === B)!.verdict = "drop";
    });
    const plan = await applyBackfill(manifest([song(B, "Final Hit", "Big Beat & Breakbeat", "2026-11-19T23:29:41.363Z")]));
    expect(plan.dropped).toEqual(["Final Hit"]);
    expect((await readSuno()).clips.find((c) => c.songId === B)!.verdict).toBe("drop");
  });

  it("groups kept songs by genre and leaves out one whose pulled take was mastered", async () => {
    const before = await songsAwaitingMaster();
    expect(before.total).toBe(2);
    expect(before.groups.map((g) => [g.genre, g.songs.map((s) => s.title)])).toEqual([
      ["Big Beat & Breakbeat", ["Acid Chase"]],
      ["Cinematic Score", ["Metallic Ticks"]],
    ]);
    expect(before.groups[0]!.songs[0]).toMatchObject({ takeId: null, tags: ["big beat"], brief: "Acid Chase brief", releaseGenre: "Electronic" });

    // Acid Chase pulled as take t-pulled, then mastered as its remaster child.
    await mkdir(ROOT, { recursive: true });
    const take = (id: string, parentId: string | null, stage: string) => ({ id, parentId, stage, kind: "music", origin: "suno-return", verdict: "kept" });
    await writeFile(path.join(ROOT, "takes.json"), JSON.stringify({ version: 1, takes: [take("t-pulled", null, "pending")] }));
    const facts = { session: "studio-one", durationS: 209, measured: {}, analyzedAt: "2026-11-20T00:00:00Z", sunoClipId: C };
    await writeFile(path.join(ROOT, "suno-facts.json"), JSON.stringify({ version: 1, facts: { "t-pulled": facts } }));
    const pulled = await songsAwaitingMaster();
    expect(pulled.groups.find((g) => g.genre === "Big Beat & Breakbeat")!.songs[0]!.takeId).toBe("t-pulled");

    await writeFile(path.join(ROOT, "takes.json"), JSON.stringify({ version: 1, takes: [take("t-pulled", null, "pending"), take("t-master", "t-pulled", "remaster")] }));
    const after = await songsAwaitingMaster();
    expect(after.total).toBe(1);
    expect(after.groups.map((g) => g.genre)).toEqual(["Cinematic Score"]);

    // Spark audio-compose-unify S2: the audio-master job's version (origin "master") counts at ANY stage - a release's
    // keepTake moves it to "finalized" - and so does one the person archived by keeping the original.
    const master = (stage: string, archivedAt?: string) => ({ ...take("t-master", "t-pulled", stage), origin: "master", ...(archivedAt === undefined ? {} : { archivedAt }) });
    for (const m of [master("finalized"), master("remaster", "2026-11-22T00:00:00.000Z")]) {
      await writeFile(path.join(ROOT, "takes.json"), JSON.stringify({ version: 1, takes: [take("t-pulled", null, "pending"), m] }));
      expect((await songsAwaitingMaster()).total).toBe(1);
    }
    // A finalized child that is not a master is not a master.
    await writeFile(path.join(ROOT, "takes.json"), JSON.stringify({ version: 1, takes: [take("t-pulled", null, "pending"), take("t-edit", "t-pulled", "finalized")] }));
    expect((await songsAwaitingMaster()).total).toBe(2);
  });
});
