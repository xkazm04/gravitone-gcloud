// THE AUDIO-MASTER JOB AND THE MASTER STAGE'S SERVER SIDE (spark audio-compose-unify S2; lib/producers/audioMaster.ts,
// lib/audio/houseCurve.ts, app/(studio)/audio/studio/_master/{read,actsCore,matched}.ts) over a temp kernel and a temp
// sound store. The FAKE lane fakes only the sidecar at its port: a launch queues one box.render job with its request
// about the source take, the drive files a kept FLAC version (origin master, stage remaster, parent = source, the
// source's title - no recipe in it), the made event carries the reference and the loudness with its basis, the view
// reads done with matched gains, keep original archives the version alone and keep master restores it as the head, and
// a release's track is swapped to the kept master. The REAL lane (skipped without the sidecar) masters a generated
// five-minute take into a FLAC under the take cap, aimed at the house genre's three kept local files. No vendor.

import { spawnSync } from "node:child_process";

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 240_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-audio-master-job-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MASTER_DEFAULT } from "@gt/domain/release";

import { AUDIO_MASTER_EVENTS, type MasterResult } from "@gt/domain/audio.master";
import { ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { jobIdSchema } from "@gt/domain/ids";
import { queryEvents } from "@gt/kernel/events-query";
import { get } from "@gt/kernel/job";
import { RESUMABLE_PRODUCERS } from "@gt/kernel/job-resume";

import { chooseReference, HOUSE_MIN, houseReference } from "../../lib/audio/houseCurve.ts";
import { SIDECAR_SCRIPT } from "../../lib/audio/sidecar.ts";
import { closeKernel, kernel } from "../../lib/kernelProcess.ts";
import { AUDIO_MASTER_LANE, audioMasterProducer, driveMaster, flacDurationS, launchMaster, masterRequestOf, masterTakeId, takeOfJob, type MasterEngines } from "../../lib/producers/audioMaster.ts";
import { producers } from "../../lib/producers/registry.ts";
import { createRelease, readRelease } from "../../lib/release/store.ts";
import { isArchived } from "../../lib/sound/archive.ts";
import { filePathAbs, readTakes } from "../../lib/sound/store.ts";
import { createTake, getTake } from "../../lib/sound/takes.ts";
import type { SoundTake } from "../../lib/sound/types.ts";
import { keepBody, runBody, swapBody } from "../../app/(studio)/audio/studio/_master/actsCore.ts";
import { matchedGains } from "../../app/(studio)/audio/studio/_master/matched.ts";
import { readMasterView } from "../../app/(studio)/audio/studio/_master/read.ts";
import type { StudioUrl } from "../../app/(studio)/audio/studio/url.ts";

const OP: Actor = { kind: "operator", id: "op-test" };
const must = <T,>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const store = must(kernel()).store;
afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

const urlOf = (take: string, release: string | null = null): StudioUrl => ({ session: null, offline: false, source: "live", stage: "master", release, take });
const jobOf = (id: string) => must(get(store, jobIdSchema.parse(id))).job;

/** A 16-bit PCM WAV of interleaved stereo: noise and a tone, deterministic (an LCG), `seconds` long. */
function wav(file: string, seconds: number, rate: number, seed: number, amp: number): void {
  const n = Math.round(seconds * rate);
  const data = Buffer.alloc(n * 4);
  let x = seed >>> 0;
  for (let i = 0; i < n; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const noise = (x / 4294967296 - 0.5) * 2;
    const v = amp * (0.6 * noise + 0.4 * Math.sin((2 * Math.PI * (110 * seed) * i) / rate));
    const s = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    data.writeInt16LE(s, i * 4);
    data.writeInt16LE(s, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0, "ascii");
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8, "ascii");
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36, "ascii");
  h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}

const GEN = path.join(ROOT, "gen");
mkdirSync(GEN, { recursive: true });

async function seedTake(id: string, genre: string | null, file: string | null, extra: Partial<SoundTake> = {}): Promise<SoundTake> {
  const bytes = file === null ? new Uint8Array([0x52, 0x49, 0x46, 0x46]) : new Uint8Array(readFileSync(file));
  const meta: Partial<SoundTake> = { id, title: `Song ${id}`, kind: "music", provider: "suno", origin: "import", verdict: "kept", stage: "pending", terms: { genre: genre === null ? [] : [genre], mood: [], instrument: [], sfxCategory: null }, prompt: "warm tape", ...extra };
  return (await createTake(meta, { bytes, mime: "audio/wav", name: `${id}.wav` })).take;
}

describe("matched loudness", () => {
  it("plays the louder side at the quieter one's level, within 0.5 LU, never a boost", () => {
    for (const [a, b] of [[-16.8, -14.1], [-9.2, -14.0], [-14.0, -14.0], [-23.37, -13.99]] as const) {
      const g = matchedGains({ lufs: a, dbtp: -1, basis: "integrated, whole file" }, { lufs: b, dbtp: -1, basis: "integrated, whole file" })!;
      expect(g.sourceDb).toBeLessThanOrEqual(0);
      expect(g.masterDb).toBeLessThanOrEqual(0);
      expect(Math.abs(a + g.sourceDb - (b + g.masterDb))).toBeLessThanOrEqual(0.5);
      expect(Math.max(g.sourceDb, g.masterDb)).toBe(0);
    }
    expect(matchedGains(null, { lufs: -14, dbtp: -1, basis: "integrated, whole file" })).toBeNull();
  });
});

describe("the house reference", () => {
  const t = (id: string, o: Partial<SoundTake> = {}): SoundTake => ({ id, kind: "music", verdict: "kept", origin: "import", parentId: null, file: { path: `files/${id}.wav`, mime: "audio/wav", bytes: 4 }, ...o }) as SoundTake;
  const src = t("src");
  it("is the genre's average of at least three kept local files, the source and its versions left out", () => {
    const peers = ["a", "b", "c"].map((id) => ({ take: t(id), genre: "Dream Pop" }));
    const noise = [
      { take: src, genre: "dream pop" },
      { take: t("child", { parentId: "src" }), genre: "dream pop" },
      { take: t("gone", { archivedAt: "2026-11-01T00:00:00.000Z" }), genre: "dream pop" },
      { take: t("mst", { origin: "master" }), genre: "dream pop" },
      { take: t("link", { file: null }), genre: "dream pop" },
      { take: t("judged", { verdict: "rejected" }), genre: "dream pop" },
      { take: t("other"), genre: "techno" },
    ];
    const r = chooseReference(src, "dream pop", [...peers, ...noise]);
    expect(r.reference).toEqual({ kind: "genre", genre: "dream pop", n: 3 });
    expect(r.takeIds).toEqual(["a", "b", "c"]);
    expect(r.cache).toMatch(/master-curves[\\/][0-9a-f]{20}\.json$/);
    // The cache is per sorted take-id set: the same set in another order is the same file.
    expect(chooseReference(src, "dream pop", [...peers].reverse()).cache).toBe(r.cache);
  });
  it("is Misu Vol 2 under three, or with no house genre, and says which", () => {
    expect(HOUSE_MIN).toBe(3);
    expect(chooseReference(src, "dream pop", [{ take: t("a"), genre: "dream pop" }, { take: t("b"), genre: "dream pop" }]).reference).toEqual({ kind: "misu", reason: "under three local files" });
    expect(chooseReference(src, undefined, []).reference).toEqual({ kind: "misu", reason: "no house genre" });
  });
});

describe("the audio-master job, the sidecar faked", () => {
  const seen: { input: string; output: string; refs: readonly string[] }[] = [];
  const fakeMaster: MasterEngines["master"] = async (input, output, recipe, o) => {
    seen.push({ input, output, refs: o.referenceFiles ?? [] });
    writeFileSync(output, new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0, 0, 0, 0x22]));
    const r: MasterResult = { recipe, input, output, before: { lufs: -17.2, truePeakDb: -2.1, lra: 5 }, after: { lufs: -14.0, truePeakDb: -1.0, lra: 5 }, ms: 7, limitDb: 0, passes: 1, target: { kind: "recipe", name: "misu-vol2" } };
    return ok(r);
  };
  const engines = async (): Promise<MasterEngines> => ({
    getTake,
    takePath: (t) => filePathAbs(t.file!.path),
    reference: houseReference,
    master: fakeMaster,
    fileTake: async (meta, file) => (await createTake(meta, file)).take,
  });
  const producer = audioMasterProducer({ engines, store: () => ok(store) });
  const withPeaks = audioMasterProducer({ engines: async () => ({ ...(await engines()), peaks: async () => [0.25, 1, 0.5] }), store: () => ok(store) });

  it("is bound on box.render in the worker's producer list", () => {
    expect(must(producers()).has(`audio-master@${AUDIO_MASTER_LANE}` as never)).toBe(true);
    expect(AUDIO_MASTER_LANE).toBe("box.render");
  });

  it("queues one job about the take, files a kept FLAC version on it, and the stage reads it done at matched levels", async () => {
    const src = await seedTake("t-src", null, null, { songId: "song-1", title: "Glass Harbour" });
    const run = must(await runBody({ takeId: src.id }, OP));
    expect(takeOfJob(run.runId)).toBe(src.id);
    expect(must(masterRequestOf(store, run.runId))).toMatchObject({ takeId: src.id, recipe: MASTER_DEFAULT, by: OP.id });
    // A second press while it is queued answers the same job.
    expect(must(launchMaster(store, src.id, { actor: OP }))).toMatchObject({ jobId: run.runId, existing: true });
    expect(must(await readMasterView(urlOf(src.id))).state).toMatchObject({ kind: "running", runId: run.runId });

    must(await driveMaster(store, run.runId, producer));
    expect(jobOf(run.runId).state).toBe("done");
    expect(seen.at(-1)!.output.endsWith(".flac")).toBe(true);
    expect(seen.at(-1)!.refs).toEqual([]);

    const m = await getTake(masterTakeId(run.runId));
    expect(m).toMatchObject({ parentId: src.id, origin: "master", stage: "remaster", verdict: "kept", title: "Glass Harbour", songId: null, provider: "suno" });
    expect(m.file?.mime).toBe("audio/flac");
    expect(m.note).toContain("Misu Vol 2 (no house genre)");
    expect(m.note).toContain("-17.2 -> -14.0 LUFS");
    expect(m.measured).toMatchObject({ lufs: -14, truePeakDb: -1 });
    const made = must(queryEvents(store, { type: [AUDIO_MASTER_EVENTS.made], subject: { kind: "take", id: src.id }, limit: 5 })).events;
    expect(made[0]?.data).toMatchObject({ masterId: m.id, reference: { kind: "misu", reason: "no house genre" }, before: { lufs: -17.2, dbtp: -2.1 }, after: { lufs: -14, dbtp: -1 }, basis: "integrated, whole file" });

    const v = must(await readMasterView(urlOf(src.id)));
    expect(v.state).toMatchObject({ kind: "done", recipe: MASTER_DEFAULT, master: { takeId: m.id, loudness: { lufs: -14, dbtp: -1, basis: "integrated, whole file" } } });
    expect(v.source.loudness).toEqual({ lufs: -17.2, dbtp: -2.1, basis: "integrated, whole file" });
    expect(v.matched).toEqual({ sourceDb: 0, masterDb: -3.2 });
    expect(v.kept).toBeUndefined();
    // The version named reads its source's stage.
    expect(must(await readMasterView(urlOf(m.id))).source.takeId).toBe(src.id);
    // A master is not mastered again.
    const again = await runBody({ takeId: m.id }, OP);
    expect(again.ok ? "" : again.error.message).toMatch(/itself a master/);

    // Keep original: the version alone is archived (its source, which carries a Suno songId, is not).
    expect(must(await keepBody({ sourceId: src.id, masterId: m.id, choice: "original" }, OP))).toEqual({ keptId: src.id });
    const after1 = (await readTakes()).takes;
    expect(isArchived(after1.find((t) => t.id === m.id)!)).toBe(true);
    expect(isArchived(after1.find((t) => t.id === src.id)!)).toBe(false);
    expect(must(await readMasterView(urlOf(src.id))).kept).toBe("original");
    // Keep master: the version is back, the stack head, and the choice reads back.
    expect(must(await keepBody({ sourceId: src.id, masterId: m.id, choice: "master" }, OP))).toEqual({ keptId: m.id });
    expect(isArchived(await getTake(m.id))).toBe(false);
    expect(must(await readMasterView(urlOf(src.id))).kept).toBe("master");
    const wrong = await keepBody({ sourceId: "t-other", masterId: m.id, choice: "master" }, OP);
    expect(wrong.ok).toBe(false);
  });

  it("a resumed step files no second take and says made once; the version carries peaks and the stage reads them", async () => {
    const src = await seedTake("t-resume", null, null, { title: "Twice Over", peaks: [0.1, 0.9, 0.4] });
    const run = must(await runBody({ takeId: src.id }, OP));
    must(await driveMaster(store, run.runId, withPeaks));
    const count = async () => (await readTakes()).takes.filter((t) => t.parentId === src.id && t.origin === "master").length;
    expect(await count()).toBe(1);
    // A worker that died after the take was filed, before the step was booked: the machine re-runs the same step
    // (packages/kernel job-resume.ts RESUMABLE_PRODUCERS holds audio-master).
    const again = await withPeaks.perform({ name: "master", estimate: { seconds: 40, usd: 0 } } as never, { job: jobOf(run.runId) } as never);
    expect(again.kind).toBe("produced");
    expect(await count()).toBe(1);
    const made = must(queryEvents(store, { type: [AUDIO_MASTER_EVENTS.made], subject: { kind: "take", id: src.id }, limit: 10 })).events;
    expect(made).toHaveLength(1);
    expect(RESUMABLE_PRODUCERS.has("audio-master")).toBe(true);

    const m = await getTake(masterTakeId(run.runId));
    expect(m.peaks).toEqual([0.25, 1, 0.5]);
    const v = must(await readMasterView(urlOf(src.id)));
    expect(v.recipe).toBe(MASTER_DEFAULT);
    expect(v.source.peaks).toEqual([0.1, 0.9, 0.4]);
    expect(v.state.kind === "done" && v.state.master.peaks).toEqual([0.25, 1, 0.5]);
  });

  it("a version whose peaks could not be read is filed without them, and the stage leaves the strip to decode", async () => {
    const src = await seedTake("t-nopeaks", null, null);
    const run = must(await runBody({ takeId: src.id }, OP));
    must(await driveMaster(store, run.runId, audioMasterProducer({ engines: async () => ({ ...(await engines()), peaks: async () => { throw new Error("ffmpeg: not found"); } }), store: () => ok(store) })));
    expect(jobOf(run.runId).state).toBe("done");
    expect((await getTake(masterTakeId(run.runId))).peaks).toBeNull();
    const v = must(await readMasterView(urlOf(src.id)));
    expect(v.source.peaks).toBeUndefined();
    expect(v.state.kind === "done" && "peaks" in v.state.master).toBe(false);
  });

  it("aims at the house genre when three kept local files share it, and swaps a release's track to the kept master", async () => {
    for (const [i, id] of ["g-1", "g-2", "g-3"].entries()) {
      const f = path.join(GEN, `${id}.wav`);
      wav(f, 1, 8000, i + 2, 0.2);
      await seedTake(id, "dream pop", f);
    }
    const src = await seedTake("t-dream", "dream pop", null, { durationS: 200, measured: { tempoBpm: null, key: null, energy: null, durationS: 200, lufs: null, truePeakDb: null } });
    const rel = must(await createRelease({ takeIds: [src.id], sessionId: null, keepTake: false, by: OP }));
    const run = must(await runBody({ takeId: src.id }, OP));
    must(await driveMaster(store, run.runId, producer));
    expect(seen.at(-1)!.refs.map((p) => path.basename(p))).toEqual(["g-1.wav", "g-2.wav", "g-3.wav"]);
    const m = await getTake(masterTakeId(run.runId));
    expect(m.note).toContain("the dream pop average of 3 kept songs");
    expect(must(await readMasterView(urlOf(src.id, rel.release.id))).reference).toEqual({ kind: "genre", genre: "dream pop", n: 3 });

    must(await keepBody({ sourceId: src.id, masterId: m.id, choice: "master" }, OP));
    expect(must(await swapBody({ release: rel.release.id, from: src.id, to: m.id }, OP)).stale).toBe(false);
    const swapped = must(await readRelease(rel.release.id)).release.tracks;
    expect(swapped.map((t) => t.takeId)).toEqual([m.id]);
    expect(swapped[0]!.audioHref).toContain(m.id);
    // Only a master of the track's take may take its place.
    const bad = await swapBody({ release: rel.release.id, from: m.id, to: "g-1" }, OP);
    expect(bad.ok).toBe(false);
  });
});

const PY = process.env["PYTHON"] ?? (process.platform === "win32" ? "python" : "python3");
const NOT_READY = ((): string | null => {
  const r = spawnSync(PY, [SIDECAR_SCRIPT, "doctor", "--json"], { encoding: "utf8", timeout: 30_000, windowsHide: true });
  const last = (r.stdout ?? "").trim().split(/\r?\n/).at(-1) ?? "";
  try {
    const d = JSON.parse(last) as { ok?: boolean; missing?: string[] };
    return d.ok === true && (d.missing ?? []).length === 0 ? null : `doctor answered ${last}`;
  } catch {
    return `${PY} did not run the sidecar`;
  }
})();
if (NOT_READY !== null) console.warn(`audio-master real lane skipped: ${NOT_READY}`);

describe.skipIf(NOT_READY !== null)("the audio-master job, the real sidecar", () => {
  it("masters a five-minute take into a 24-bit FLAC version under the take cap, toward the house genre, -14 LUFS / -1 dBTP", async () => {
    for (const [i, id] of ["r-1", "r-2", "r-3"].entries()) {
      const f = path.join(GEN, `${id}.wav`);
      wav(f, 20, 44100, i + 3, 0.3);
      await seedTake(id, "slowcore", f);
    }
    const f = path.join(GEN, "five.wav");
    wav(f, 300, 44100, 7, 0.08);
    const src = await seedTake("t-five", "slowcore", f, { title: "Five Minutes" });
    const run = must(await runBody({ takeId: src.id }, OP));
    must(await driveMaster(store, run.runId, audioMasterProducer({ store: () => ok(store) })));
    expect(jobOf(run.runId).state).toBe("done");
    const m = await getTake(masterTakeId(run.runId));
    expect(m).toMatchObject({ parentId: src.id, origin: "master", stage: "remaster", title: "Five Minutes" });
    expect(m.file?.mime).toBe("audio/flac");
    const bytes = statSync(filePathAbs(m.file!.path)).size;
    expect(bytes).toBeLessThan(60 * 1024 * 1024);
    expect(readFileSync(filePathAbs(m.file!.path)).subarray(0, 4).toString("ascii")).toBe("fLaC");
    const v = must(await readMasterView(urlOf(src.id)));
    expect(v.reference).toEqual({ kind: "genre", genre: "slowcore", n: 3 });
    if (v.state.kind !== "done") throw new Error(`state ${v.state.kind}`);
    expect(Math.abs(v.state.master.loudness!.lufs + 14)).toBeLessThanOrEqual(0.5);
    expect(v.state.master.loudness!.dbtp).toBeLessThanOrEqual(-1);
    expect(v.source.loudness!.lufs).toBeLessThan(-20);
    const g = v.matched!;
    expect(Math.abs(v.source.loudness!.lufs + g.sourceDb - (v.state.master.loudness!.lufs + g.masterDb))).toBeLessThanOrEqual(0.5);
    expect(m.note).toContain("the slowcore average of 3 kept songs");
    // The version's waveform, read from its FLAC at job time (ffmpeg), so the strip draws it without a decode.
    expect(m.peaks).toHaveLength(120);
    expect(v.state.master.peaks).toHaveLength(120);
  });
});

describe("a master version states its own length (release refuses a take with no measured length)", () => {
  // fLaC + a STREAMINFO block header (4 bytes) + min/max block (4) + min/max frame (6), then 48000 Hz, stereo, 24-bit,
  // 14,400,000 samples = 300 s.
  const header = (rate: number, total: number): Uint8Array => {
    const b = new Uint8Array(42);
    b.set([0x66, 0x4c, 0x61, 0x43, 0x00, 0x00, 0x00, 0x22], 0);
    b[18] = (rate >> 12) & 0xff;
    b[19] = (rate >> 4) & 0xff;
    b[20] = ((rate & 0x0f) << 4) | (1 << 1) | 0; // channels-1 = 1, bps-1 high bit 0
    b[21] = (23 << 4) & 0xf0 | Math.floor(total / 2 ** 32) & 0x0f; // bps-1 = 23 (low 4 bits), total's top 4 bits
    const lo = total % 2 ** 32;
    b[22] = (lo >>> 24) & 0xff;
    b[23] = (lo >>> 16) & 0xff;
    b[24] = (lo >>> 8) & 0xff;
    b[25] = lo & 0xff;
    return b;
  };
  it("reads 300 s from a 48 kHz STREAMINFO", () => {
    expect(flacDurationS(header(48000, 14_400_000))).toBe(300);
  });
  it("says null for bytes that are not a FLAC, or a FLAC with no stated total", () => {
    expect(flacDurationS(new TextEncoder().encode("RIFF....WAVEfmt "))).toBeNull();
    expect(flacDurationS(header(48000, 0))).toBeNull();
  });
});
