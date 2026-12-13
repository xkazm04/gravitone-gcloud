// THE MIX ENGINE (spark audio-control WP2): a production's mix as the dub lay's argv, the remix, the plan. Nothing here is a
// live cut: ffmpeg is a fake reading the argv it was handed (the rendered case runs ffmpeg lavfi signals only, offline),
// no vendor was called, every store is a temp file.
//
// THE GOLDEN. The argv below was captured from the code BEFORE this spark (83363776) for a two-line fixture with a bed, a
// bed-only fixture and a bare one. A cut with no mix, or a mix whose clips set no keys, must hand ffmpeg these bytes: arm d
// (lib/cut/dialogueMix.ts) is never re-tuned.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

// Every store is a temp one: the kernel's file, its blobs beside it, and the v1 sound store (SOUND_STORE_DIR).
const DIRS = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const p = process.getBuiltinModule("node:path");
  const root = fs.mkdtempSync(p.join(os.tmpdir(), "gt-production-mix-test-"));
  process.env["SOUND_STORE_DIR"] = p.join(root, "sound");
  return root;
});

import type { Result } from "@gt/domain/errors";
import type { ProductionId } from "@gt/domain/production";
import { blobStore, type BlobRef } from "@gt/kernel/blob";
import { createCastCharacterIn } from "@gt/kernel/characters/store";
import { DRY } from "@gt/kernel/dryrun";
import { enqueueIn } from "@gt/kernel/job";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { decideAudioIn } from "@gt/kernel/productions/audio";
import { saveRolesIn } from "@gt/kernel/productions/cast";
import { appendTake, cutsOf, markTakeProven, moveProductionIn, readProduction, settleTake, startProductionIn } from "@gt/kernel/productions/store";
import type { Store } from "@gt/kernel/store";

import { dialogueStemArgs } from "../../lib/cut/dialogueMix.ts";
import { BUS_DEFAULTS, clipKeys, nudged } from "../../lib/cut/mixPlan.ts";
import { finalPiles } from "../../lib/decision/v1/sources/final.ts";
import type { Spawn } from "../../lib/foundry/scout/ingest.ts";
import { blobRootOf } from "../../lib/kernelProcess.ts";
import { cutJobId, cutRequestOf, driveCut, requestCutIn, type CutLaunch } from "../../lib/producers/productionCut.ts";
import { layArgs, layMeasureArgs, type CutEngines } from "../../lib/producers/productionCutActs.ts";
import { placeSfx, REMIX_DRY_BASE, REMIX_NO_PICTURE, requestRemix, resolveMixPlan, sfxCandidates, writeMix, type RequestRemixInput } from "../../lib/producers/productionMix.ts";
import { silentWav } from "../../lib/producers/voice.ts";

const GOLDEN = {
  twoLay: ["-v","error","-y","-i","/in.mp4","-i","/a.wav","-i","/b.wav","-i","/room.wav","-i","/bed.mp3","-filter_complex","[3:a]aresample=48000,asplit=2[ir0][ir1];[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.0500,asetpts=PTS-STARTPTS,volume=-7.40dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=1.102305*c0|c1=0.885959*c0[p0];[p0]asplit=2[p0d][p0w];[p0w][ir0]afir=irnorm=2:irlink=1,volume=-14dB[p0x];[p0d][p0x]amix=inputs=2:normalize=0:duration=first[r0];[r0]adelay=delays=980:all=1[l0];[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.1190,asetpts=PTS-STARTPTS,atrim=end=1.3600,afade=t=out:st=1.3300:d=0.03,volume=-6.30dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=0.896309*c0|c1=1.093906*c0[p1];[p1]asplit=2[p1d][p1w];[p1w][ir1]afir=irnorm=2:irlink=1,volume=-14dB[p1x];[p1d][p1x]amix=inputs=2:normalize=0:duration=first[r1];[r1]adelay=delays=3040:all=1[l1];[l0][l1]amix=inputs=2:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=end=4.40000[vbus];[4:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-14.00dB,apad,atrim=end=4.40000[bed];[vbus]asplit=2[vkey][vmix];[bed][vkey]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=300:makeup=1[ducked];[ducked][vmix]amix=inputs=2:normalize=0:duration=first[pre];[pre]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]","-map","0:v","-map","[a]","-t","4.400","-c:v","copy","-c:a","aac","-b:a","384k","-ar","48000","-movflags","+faststart","/o.mp4"],
  twoLayM: ["-v","error","-y","-i","/in.mp4","-i","/a.wav","-i","/b.wav","-i","/room.wav","-i","/bed.mp3","-filter_complex","[3:a]aresample=48000,asplit=2[ir0][ir1];[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.0500,asetpts=PTS-STARTPTS,volume=-7.40dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=1.102305*c0|c1=0.885959*c0[p0];[p0]asplit=2[p0d][p0w];[p0w][ir0]afir=irnorm=2:irlink=1,volume=-14dB[p0x];[p0d][p0x]amix=inputs=2:normalize=0:duration=first[r0];[r0]adelay=delays=980:all=1[l0];[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.1190,asetpts=PTS-STARTPTS,atrim=end=1.3600,afade=t=out:st=1.3300:d=0.03,volume=-6.30dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=0.896309*c0|c1=1.093906*c0[p1];[p1]asplit=2[p1d][p1w];[p1w][ir1]afir=irnorm=2:irlink=1,volume=-14dB[p1x];[p1d][p1x]amix=inputs=2:normalize=0:duration=first[r1];[r1]adelay=delays=3040:all=1[l1];[l0][l1]amix=inputs=2:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=end=4.40000[vbus];[4:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-14.00dB,apad,atrim=end=4.40000[bed];[vbus]asplit=2[vkey][vmix];[bed][vkey]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=300:makeup=1[ducked];[ducked][vmix]amix=inputs=2:normalize=0:duration=first[pre];[pre]loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=-26.47:measured_TP=-10.79:measured_LRA=2.90:measured_thresh=-36.9:offset=0.1:linear=true:print_format=json,aresample=48000[a]","-map","0:v","-map","[a]","-t","4.400","-c:v","copy","-c:a","aac","-b:a","384k","-ar","48000","-movflags","+faststart","/o.mp4"],
  twoMeasure: ["-hide_banner","-nostats","-y","-i","/in.mp4","-i","/a.wav","-i","/b.wav","-i","/room.wav","-i","/bed.mp3","-filter_complex","[3:a]aresample=48000,asplit=2[ir0][ir1];[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.0500,asetpts=PTS-STARTPTS,volume=-7.40dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=1.102305*c0|c1=0.885959*c0[p0];[p0]asplit=2[p0d][p0w];[p0w][ir0]afir=irnorm=2:irlink=1,volume=-14dB[p0x];[p0d][p0x]amix=inputs=2:normalize=0:duration=first[r0];[r0]adelay=delays=980:all=1[l0];[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.1190,asetpts=PTS-STARTPTS,atrim=end=1.3600,afade=t=out:st=1.3300:d=0.03,volume=-6.30dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=0.896309*c0|c1=1.093906*c0[p1];[p1]asplit=2[p1d][p1w];[p1w][ir1]afir=irnorm=2:irlink=1,volume=-14dB[p1x];[p1d][p1x]amix=inputs=2:normalize=0:duration=first[r1];[r1]adelay=delays=3040:all=1[l1];[l0][l1]amix=inputs=2:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=end=4.40000[vbus];[4:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-14.00dB,apad,atrim=end=4.40000[bed];[vbus]asplit=2[vkey][vmix];[bed][vkey]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=300:makeup=1[ducked];[ducked][vmix]amix=inputs=2:normalize=0:duration=first[pre];[pre]loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json[a]","-map","[a]","-f","null","-"],
  bedOnly: ["-v","error","-y","-i","/in.mp4","-i","/bed.mp3","-filter_complex","[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=-5dB,apad[nat];[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=-14dB[bed];[nat][bed]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89[a]","-map","0:v","-map","[a]","-t","9.000","-c:v","copy","-c:a","aac","-b:a","384k","-ar","48000","-movflags","+faststart","/o.mp4"],
  nothing: ["-v","error","-y","-i","/in.mp4","-filter_complex","[0:a]aresample=48000,aformat=channel_layouts=stereo,apad[nat];[nat]amix=inputs=1:duration=first:normalize=0,alimiter=limit=0.89[a]","-map","0:v","-map","[a]","-t","9.000","-c:v","copy","-c:a","aac","-b:a","384k","-ar","48000","-movflags","+faststart","/o.mp4"],
  stemVoice: ["-v","error","-y","-i","/in.mp4","-i","/a.wav","-i","/b.wav","-i","/room.wav","-i","/bed.mp3","-filter_complex","[3:a]aresample=48000,asplit=2[ir0][ir1];[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.0500,asetpts=PTS-STARTPTS,volume=-7.40dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=1.102305*c0|c1=0.885959*c0[p0];[p0]asplit=2[p0d][p0w];[p0w][ir0]afir=irnorm=2:irlink=1,volume=-14dB[p0x];[p0d][p0x]amix=inputs=2:normalize=0:duration=first[r0];[r0]adelay=delays=980:all=1[l0];[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.1190,asetpts=PTS-STARTPTS,atrim=end=1.3600,afade=t=out:st=1.3300:d=0.03,volume=-6.30dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=0.896309*c0|c1=1.093906*c0[p1];[p1]asplit=2[p1d][p1w];[p1w][ir1]afir=irnorm=2:irlink=1,volume=-14dB[p1x];[p1d][p1x]amix=inputs=2:normalize=0:duration=first[r1];[r1]adelay=delays=3040:all=1[l1];[l0][l1]amix=inputs=2:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=end=4.40000[vbus];[vbus]anull[a]","-map","[a]","-c:a","pcm_f32le","-ar","48000","/s.wav"],
  stemBed: ["-v","error","-y","-i","/in.mp4","-i","/a.wav","-i","/b.wav","-i","/room.wav","-i","/bed.mp3","-filter_complex","[3:a]aresample=48000,asplit=2[ir0][ir1];[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.0500,asetpts=PTS-STARTPTS,volume=-7.40dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=1.102305*c0|c1=0.885959*c0[p0];[p0]asplit=2[p0d][p0w];[p0w][ir0]afir=irnorm=2:irlink=1,volume=-14dB[p0x];[p0d][p0x]amix=inputs=2:normalize=0:duration=first[r0];[r0]adelay=delays=980:all=1[l0];[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.1190,asetpts=PTS-STARTPTS,atrim=end=1.3600,afade=t=out:st=1.3300:d=0.03,volume=-6.30dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=0.896309*c0|c1=1.093906*c0[p1];[p1]asplit=2[p1d][p1w];[p1w][ir1]afir=irnorm=2:irlink=1,volume=-14dB[p1x];[p1d][p1x]amix=inputs=2:normalize=0:duration=first[r1];[r1]adelay=delays=3040:all=1[l1];[l0][l1]amix=inputs=2:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=end=4.40000[vbus];[4:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-14.00dB,apad,atrim=end=4.40000[bed];[vbus]asplit=2[vkey][vmix];[bed][vkey]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=300:makeup=1[ducked];[ducked]anull[a]","-map","[a]","-c:a","pcm_f32le","-ar","48000","/s.wav"],
} as const;

const LINES = [
  { file: "/a.wav", startS: 0.98, trimS: 0.05, durS: 1.6, x: 0.27, direction: "low and urgent", lufs: -15.6 },
  { file: "/b.wav", startS: 3.04, trimS: 0.119, durS: 1.5, x: 0.71, direction: "quietly", lufs: -19.7 },
];
const TWO = { video: "/in.mp4", lines: LINES, bed: "/bed.mp3", ir: "/room.wav", totalS: 4.4, out: "/o.mp4" };
const MEASURED = { input_i: "-26.47", input_tp: "-10.79", input_lra: "2.90", input_thresh: "-36.9", target_offset: "0.1" };

describe("the golden: no mix, today's bytes", () => {
  it("two lines and a bed: the lay, its measured pass 2 and pass 1, byte-identical", () => {
    expect(layArgs(TWO)).toEqual(GOLDEN.twoLay);
    expect(layArgs(TWO, MEASURED)).toEqual(GOLDEN.twoLayM);
    expect(layMeasureArgs(TWO)).toEqual(GOLDEN.twoMeasure);
  });

  it("a bed with no lines, and nothing at all, byte-identical", () => {
    expect(layArgs({ video: "/in.mp4", lines: [], bed: "/bed.mp3", totalS: 9, out: "/o.mp4" })).toEqual(GOLDEN.bedOnly);
    expect(layArgs({ video: "/in.mp4", lines: [], totalS: 9, out: "/o.mp4" })).toEqual(GOLDEN.nothing);
  });

  it("the voice and bed taps, byte-identical", () => {
    const input = { video: "/in.mp4", ir: "/room.wav", lines: LINES, bed: { file: "/bed.mp3", gainDb: -14 }, totalS: 4.4, out: "/s.wav" };
    expect(dialogueStemArgs(input, "voice")).toEqual(GOLDEN.stemVoice);
    expect(dialogueStemArgs(input, "bed")).toEqual(GOLDEN.stemBed);
  });
});

describe("the mix's hand on the lay's argv", () => {
  it("a mix of clips that set no keys is still the golden", () => {
    const bare = clipKeys({ id: "line:r1", kind: "line", roleId: "r1" });
    expect(bare).toEqual({});
    expect(layArgs({ ...TWO, lines: LINES.map((l) => ({ ...l, ...bare })), sfx: [] })).toEqual(GOLDEN.twoLay);
    expect(layArgs({ video: "/in.mp4", lines: [], bed: "/bed.mp3", totalS: 9, out: "/o.mp4", sfx: [] })).toEqual(GOLDEN.bedOnly);
  });

  it("offsetMs nudges a measured start, never before the head", () => {
    expect(nudged(0.98, undefined)).toBe(0.98);
    expect(nudged(0.98, 120)).toBe(1.1);
    expect(nudged(0.1, -500)).toBe(0);
  });

  it("bedDb sets the bed under lines and under a bed-only lay", () => {
    expect(layArgs({ ...TWO, bus: { bedDb: -20 } }).join(" ")).toContain("volume=-20.00dB,apad,atrim=end=4.40000[bed]");
    expect(layArgs({ video: "/in.mp4", lines: [], bed: "/bed.mp3", totalS: 9, out: "/o.mp4", bus: { bedDb: -20 } }).join(" ")).toContain("volume=-20dB[bed]");
  });

  it("an effect with no lines: the native sound at -5 dB under it, on its own bus, limited", () => {
    const a = layArgs({ video: "/in.mp4", lines: [], totalS: 9, out: "/o.mp4", ir: "/room.wav", sfx: [{ file: "/fx.wav", startS: 2, lufs: -26 }] });
    expect(a.slice(0, 7)).toEqual(["-v", "error", "-y", "-i", "/in.mp4", "-i", "/fx.wav"]);
    const g = a[a.indexOf("-filter_complex") + 1] ?? "";
    expect(g).toContain("[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=-5dB,apad[nat]");
    expect(g).toContain("[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=6.00dB[q0];[q0]adelay=delays=2000:all=1[f0]");
    expect(g).toContain("[nat][fxbus]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89[a]");
    // In the room, with a bed: the impulse is an input after the bed.
    const r = layArgs({ video: "/in.mp4", lines: [], bed: "/bed.mp3", totalS: 9, out: "/o.mp4", ir: "/room.wav", sfx: [{ file: "/fx.wav", startS: 2, preset: "scene" }] });
    expect(r.slice(3, 11)).toEqual(["-i", "/in.mp4", "-i", "/bed.mp3", "-i", "/room.wav", "-i", "/fx.wav"]);
    expect(r.join(" ")).toContain("[2:a]aresample=48000,asplit=1[irf0];[3:a]aresample=48000,aformat=channel_layouts=stereo[q0]");
    expect(r.join(" ")).toContain("[nat][bed][fxbus]amix=inputs=3");
  });
});

/* -- the door, on a temp kernel and a temp sound store -- */

const OP = { kind: "operator", id: "op" } as const;
const AGENT = { kind: "agent", id: "a" } as const;
const MACHINE = { kind: "machine", id: "m" } as const;
const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
let kernels: Kernel[] = [];
afterEach(() => {
  for (const k of kernels) k.close();
  kernels = [];
});
afterAll(() => rmSync(DIRS, { recursive: true, force: true }));

const SOUND = process.env["SOUND_STORE_DIR"] ?? "";
const soundTake = (id: string, kind: "sfx" | "music", over: Record<string, unknown> = {}) => ({ id, kind, title: id === "st_fx1" ? "door slam" : id, prompt: "a heavy door slams", durationS: 0.5, file: { path: `fx/${id}.wav`, mime: "audio/wav", bytes: 44 }, createdAt: "2026-12-01T00:00:00.000Z", ...over });
mkdirSync(path.join(SOUND, "fx"), { recursive: true });
for (const id of ["st_fx1", "st_fx2", "st_old", "st_mus"]) writeFileSync(path.join(SOUND, "fx", `${id}.wav`), new Uint8Array(silentWav(1)));
writeFileSync(path.join(SOUND, "takes.json"), JSON.stringify({ version: 1, takes: [soundTake("st_fx1", "sfx"), soundTake("st_fx2", "sfx", { createdAt: "2026-12-02T00:00:00.000Z" }), soundTake("st_old", "sfx", { archivedAt: "2026-12-03T00:00:00.000Z" }), soundTake("st_mus", "music"), soundTake("st_gone", "sfx")] }));

function world(): { store: Store; location: string } {
  const dir = mkdtempSync(path.join(DIRS, "w-"));
  const location = path.join(dir, "k.sqlite");
  const k = must(openKernel(location, { snapshotDir: dir }));
  kernels.push(k);
  return { store: k.store, location };
}
const put = async (store: Store, bytes: Uint8Array, mime: string): Promise<BlobRef> => must(await blobStore(blobRootOf(store)).put(bytes, mime));
const served = (ref: BlobRef): string => `/api/blob/${ref.sha256}?type=${encodeURIComponent(ref.mime)}`;

/** A production at cutting, one role cast on a stored voice job's preview, the dub route (production-cut.test.ts's walk). */
async function atCutting(store: Store): Promise<{ id: ProductionId; roleId: string }> {
  const still = await put(store, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9]), "image/png");
  const video = await put(store, new Uint8Array([0, 0, 0, 0x18, 0x66, 9]), "video/mp4");
  const voice = await put(store, new Uint8Array(silentWav(1)), "audio/wav");
  const board = { logline: "the toll collector collects", aspect: "16:9" as const, panels: [{ id: "panel-1", beat: "the toll", prompt: "a toll gate", still }] };
  const id = must(store.tx((t) => startProductionIn(t, { source: { kind: "outline", ref: "o-1" }, title: "The Toll", board }, OP))).id as ProductionId;
  must(
    store.tx((t) => {
      const take = appendTake(t, id, { kind: "hero", beats: ["the toll"], frames: ["panel-1"], prompt: "motion", seed: 1, engine: "fake", jobId: "job:fake:1", dry: false }, OP).take;
      settleTake(t, id, take.id, { state: "ready", video: served(video), durationS: 5, gpuSeconds: 1 }, OP);
      markTakeProven(t, id, take.id, OP);
      moveProductionIn(t, id, "casting", OP);
      saveRolesIn(t, id, [{ name: "Harbourmaster", brief: "weathered", auditionScript: "The tide does not wait for me." }], OP);
      const role = readProduction(t, id)?.roles[0];
      if (role === undefined) throw new Error("no role");
      const character = createCastCharacterIn(t, { card: { name: "H", look: "weathered", personality: "patient", age: 40 }, images: [{ role: "portrait", blob: still }] }, OP);
      t.run("UPDATE productions SET roles = ?, stage = 'audio' WHERE id = ?", JSON.stringify([{ ...role, cast: { characterId: character.id, voiceId: "vendor-1", roundId: "round-1", pickedAt: t.at, pickedBy: "op" } }]), id);
      t.run("INSERT INTO cast_rounds (production_id, id, role_id, n, at, voice_job_id, pick_voice) VALUES (?, 'round-1', ?, 1, ?, 'job:voices:1', 'voice-1')", id, role.id, t.at);
      enqueueIn(t, { id: "job:voices:1", of: { kind: "run", id: "x" }, producer: "production-voices", lane: "cloud.elevenlabs", mode: DRY }, OP);
      t.run("INSERT INTO job_outputs (job_id, step, output, fence, at) VALUES ('job:voices:1', 'level:1', ?, 1, ?)", JSON.stringify({ i: 1, blob: voice, lufs: -18 }), t.at);
      decideAudioIn(t, id, { voice: "dub", music: "none" }, OP);
      moveProductionIn(t, id, "cutting", OP);
    }),
  );
  return { id, roleId: must(store.read((r) => readProduction(r, id)))?.roles[0]?.id ?? "" };
}

type Log = { calls: { bin: string; args: readonly string[] }[] };
/** ffmpeg and the craft scripts faked: every argv recorded, an output file written where one is asked for. */
const fakeSpawn =
  (log: Log): Spawn =>
  async (bin, args) => {
    log.calls.push({ bin, args });
    const out = args[args.length - 1];
    const mp4 = args.find((a) => a.endsWith("out.mp4")) ?? (out?.endsWith(".mp4") ? out : undefined);
    if (mp4 !== undefined) await writeFile(mp4, new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 7]));
    return { ok: true, stdout: Buffer.alloc(0), stderr: "" };
  };
const engines = (log: Log): CutEngines => ({ spawn: fakeSpawn(log), node: process.execPath, ffmpeg: "ffmpeg", probe: async () => 5, onset: async () => undefined, loudness: async () => -20 });

async function launch(go: (token?: string) => Promise<Result<CutLaunch>>): Promise<string> {
  const first = must(await go());
  if (first.kind !== "receipt") throw new Error(`no receipt: ${first.kind}`);
  const done = must(await go(first.receipt.token));
  if (done.kind !== "launched") throw new Error(`no launch: ${done.kind}`);
  return done.jobId;
}
const cut = (store: Store, id: ProductionId, mode: "dry" | "live") => launch((token) => requestCutIn(store, { id, takes: ["take-1"], mode, by: "op", actor: OP, dryOnly: false, ...(token === undefined ? {} : { token }) }));
const remixAsk = (id: string, mode: "dry" | "live", actor: RequestRemixInput["actor"] = AGENT): RequestRemixInput => ({ id, mode, by: actor.id, actor, dryOnly: false });
const remix = (store: Store, id: string, mode: "dry" | "live", actor: RequestRemixInput["actor"] = AGENT) => launch((token) => requestRemix(store, { ...remixAsk(id, mode, actor), ...(token === undefined ? {} : { token }) }));
const layOf = (log: Log): string => log.calls.find((c) => c.args.at(-1)?.endsWith("laid.mp4") === true)?.args.join(" ") ?? "";
const refusalOf = async (store: Store, id: string, mode: "dry" | "live" = "dry"): Promise<string> => {
  const r = await requestRemix(store, remixAsk(id, mode));
  return r.ok ? "" : r.error.message;
};

describe("the mix door", () => {
  it("effects: the sound store's own, newest first, archived, music and fileless left out; a write checks the take", async () => {
    const fx = must(await sfxCandidates());
    expect(fx.map((c) => c.takeId)).toEqual(["st_fx2", "st_fx1"]);
    expect(must(await sfxCandidates(1)).map((c) => c.takeId)).toEqual(["st_fx2"]);
    expect(fx[1]).toEqual({ takeId: "st_fx1", prompt: "a heavy door slams", durS: 0.5, href: "/api/sound/takes/st_fx1/file", at: "2026-12-01T00:00:00.000Z" });
    const { store } = world();
    const { id } = await atCutting(store);
    const music = await placeSfx(store, id, { takeId: "st_mus", startS: 1 }, AGENT);
    expect(music.ok ? "" : music.error.message).toBe("mix: st_mus is a music take, not an effect");
    const gone = await writeMix(store, id, { clips: [{ id: "sfx:1", kind: "sfx", takeId: "st_gone", startS: 1 }] }, OP);
    expect(gone.ok ? "" : gone.error.message).toBe("mix: st_gone's file is missing from the sound store");
    expect((await placeSfx(store, id, { takeId: "st_fx1", startS: 1 }, MACHINE)).ok).toBe(false);
    const placed = must(await placeSfx(store, id, { takeId: "st_fx1", startS: 1, gainDb: -3, preset: "scene" }, AGENT));
    expect(placed.clipId).toBe("sfx:1");
    expect(must(await placeSfx(store, id, { takeId: "st_fx2", startS: 2 }, OP)).clipId).toBe("sfx:2");
  });

  it("the plan before any cut: each value resolved, the bus at today's constants, the remix refused", async () => {
    const { store } = world();
    const { id, roleId } = await atCutting(store);
    must(await writeMix(store, id, { clips: [{ id: `line:${roleId}`, kind: "line", roleId, offsetMs: 300, preset: "distant" }] }, OP));
    must(await placeSfx(store, id, { takeId: "st_fx1", startS: 1.5, pan: -0.5 }, AGENT));
    const fake: CutEngines = { probe: async () => 2.5, onset: async () => 0.12, loudness: async () => -26 };
    const plan = must(await resolveMixPlan(store, id, { engines: fake }));
    expect(plan.bus).toEqual(BUS_DEFAULTS);
    expect(plan.bus).toEqual({ duck: { ratio: 8, attackMs: 20, releaseMs: 300 }, bedDb: -14, loudness: { lufs: -14, tpDb: -1.5 } });
    const [line, fx] = plan.clips;
    expect(line).toMatchObject({ id: `line:${roleId}`, kind: "line", name: "Harbourmaster", startS: 0.3, trimS: 0.12, durS: 2.5, autoGainDb: 1, gainDb: 0, pan: 0, offsetMs: 300, mute: false, preset: "distant" });
    expect(line?.href).toMatch(/^\/api\/blob\/[0-9a-f]{64}\?type=audio%2Fwav$/);
    expect(fx).toEqual({ id: "sfx:1", kind: "sfx", name: "door slam", href: "/api/sound/takes/st_fx1/file", startS: 1.5, trimS: 0, durS: 2.5, autoGainDb: 6, gainDb: 0, pan: -0.5, offsetMs: 0, mute: false, preset: "natural" });
    expect(plan.picture).toBeUndefined();
    expect(plan.music).toBeUndefined();
    expect(plan.mix?.clips.length).toBe(2);
    expect(plan.remixRefusal).toBe("production: a remix re-lays a cut; there is none yet");
  });

  it("the first cut carries the mix: the line's keys and offset, the placed effect's bytes, the bus", async () => {
    const { store, location } = world();
    const { id, roleId } = await atCutting(store);
    must(await writeMix(store, id, { clips: [{ id: `line:${roleId}`, kind: "line", roleId, gainDb: 3, pan: 0.4, offsetMs: 250, preset: "radio" }], bus: { loudness: { lufs: -16, tpDb: -1 } } }, OP));
    must(await placeSfx(store, id, { takeId: "st_fx1", startS: 1 }, AGENT));
    const jobId = await cut(store, id, "live");
    const req = must(cutRequestOf(store, jobId));
    expect(req.lines[0]).toMatchObject({ gainDb: 3, pan: 0.4, offsetMs: 250, preset: "radio" });
    expect(req.sfx?.[0]).toMatchObject({ clipId: "sfx:1", takeId: "st_fx1", name: "door slam", startS: 1 });
    expect(must(await blobStore(blobRootOf(store)).read(req.sfx?.[0]?.audio ?? req.lines[0]!.audio)).length).toBeGreaterThan(44);
    expect(req.bus).toEqual({ loudness: { lufs: -16, tpDb: -1 } });
    const log: Log = { calls: [] };
    await driveCut(store, location, jobId, { dryOnly: false, engines: engines(log) });
    const lay = layOf(log);
    expect(lay).toContain("volume=0.00dB,highpass=f=300,lowpass=f=3400,pan=stereo");
    expect(lay).toContain("adelay=delays=450:all=1[l0]");
    // The fake probe calls the effect 5 s long: from 1 s it outruns the 5 s picture and is cut at its end, with the fade.
    expect(lay).toContain("[3:a]aresample=48000,aformat=channel_layouts=stereo,atrim=end=4.0000,afade=t=out:st=3.9700:d=0.03,volume=0.00dB[q0];[q0]adelay=delays=1000:all=1[f0]");
    expect(lay).toContain("[vbus][fxbus]amix=inputs=2:normalize=0:duration=first[pre];[pre]loudnorm=I=-16:TP=-1:LRA=11,aresample=48000[a]");
    const p = must(store.read((r) => readProduction(r, id)));
    expect(p?.cut?.state).toBe("on-board");
    expect(p?.cut?.note).toContain("door slam's effect runs past the picture's end and was cut there");
  });

  it("a remix: refused while assembling and over a dry base; an agent's lands at $0 with no assembly and supersedes the cut on the Board", async () => {
    const { store, location } = world();
    const { id, roleId } = await atCutting(store);
    expect(await refusalOf(store, id)).toBe("production: a remix re-lays a cut; there is none yet");
    const dry = await cut(store, id, "dry");
    await driveCut(store, location, dry, { dryOnly: false, engines: engines({ calls: [] }) });
    expect(await refusalOf(store, id)).toBe(REMIX_DRY_BASE);
    expect(must(await resolveMixPlan(store, id, { engines: { probe: async () => 1 } })).remixRefusal).toBe(REMIX_DRY_BASE);
    const live = await cut(store, id, "live");
    expect(await refusalOf(store, id)).toBe("production: cut-2 is still assembling; it lands before a remix");
    await driveCut(store, location, live, { dryOnly: false, engines: engines({ calls: [] }) });
    expect(must(store.read((r) => readProduction(r, id)))?.cut?.state).toBe("on-board");
    const plan = must(await resolveMixPlan(store, id, { engines: { probe: async () => 1 } }));
    expect(plan.remixRefusal).toBeUndefined();
    expect(plan.picture).toMatchObject({ cutId: "cut-2", durationS: 5 });
    expect((await requestRemix(store, remixAsk(id, "dry", MACHINE))).ok).toBe(false);

    must(await writeMix(store, id, { clips: [{ id: `line:${roleId}`, kind: "line", roleId, gainDb: -6 }] }, AGENT));
    const receipt = must(await requestRemix(store, remixAsk(id, "live")));
    if (receipt.kind !== "receipt") throw new Error("no receipt");
    expect(receipt.receipt.lines.map((l) => l.label)).toEqual(["re-lay the mix"]);
    expect(receipt.receipt.lines.map((l) => l.usd)).toEqual([0]);
    expect(receipt.receipt.totals.usd).toBe(0);
    const jobId = await remix(store, id, "live");
    expect(jobId).toBe(cutJobId(id, "cut-3"));
    expect(must(cutRequestOf(store, jobId)).assembled?.cutId).toBe("cut-2");
    const log: Log = { calls: [] };
    await driveCut(store, location, jobId, { dryOnly: false, engines: engines(log) });
    expect(log.calls.some((c) => c.bin === process.execPath)).toBe(false);
    expect(layOf(log)).toContain("volume=-9.00dB,highpass=f=90");
    const cuts = must(store.read((r) => cutsOf(r, id)));
    expect(cuts.map((c) => [c.id, c.state])).toEqual([["cut-1", "rehearsed"], ["cut-2", "superseded"], ["cut-3", "on-board"]]);
    expect(cuts[2]?.remixOf).toBe("cut-2");
    expect(must(finalPiles(store)).map((w) => w.packetId)).toEqual([`pkt:final:${id}/cut-3`]);

    // A remix of the remix re-lays the same picture, now through cut-3's request; a dry one rehearses and supersedes nothing.
    const again = await remix(store, id, "dry", OP);
    expect(must(cutRequestOf(store, again)).assembled?.cutId).toBe("cut-3");
    await driveCut(store, location, again, { dryOnly: false, engines: engines({ calls: [] }) });
    expect(must(store.read((r) => cutsOf(r, id))).map((c) => c.state)).toEqual(["rehearsed", "superseded", "on-board", "rehearsed"]);
  });

  it("a remix whose base picture left the blob store fails, naming the cut", async () => {
    const { store, location } = world();
    const { id } = await atCutting(store);
    const live = await cut(store, id, "live");
    await driveCut(store, location, live, { dryOnly: false, engines: engines({ calls: [] }) });
    const jobId = await remix(store, id, "live");
    const base = must(cutRequestOf(store, jobId)).assembled?.video;
    if (base === undefined) throw new Error("no base");
    rmSync(must(blobStore(blobRootOf(store)).pathOf(base)), { force: true });
    await driveCut(store, location, jobId, { dryOnly: false, engines: engines({ calls: [] }) });
    const cuts = must(store.read((r) => cutsOf(r, id)));
    expect(cuts.map((c) => c.state)).toEqual(["on-board", "failed"]);
    expect(cuts[1]?.error).toContain("the remix's base picture, cut-1's, is not in the blob store");
    expect(await refusalOf(store, id)).toBe(REMIX_NO_PICTURE);
  });
});
