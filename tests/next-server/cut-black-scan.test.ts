// The black scan of an assembled cut (lib/cut/blackScan.ts), with the planted cases that found its fault: named bare,
// blackdetect inherits a 2 s minimum and reported 0 of 2 planted black inserts (1.0 s, 0.5 s) on the Front Row Job film.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { binsFrom } from "../../lib/foundry/scout/ingest.ts";
import { BLACK_FILTER, BLACK_MIN_S, BLACK_PIX_TH, blackScanArgs, blackScanNote, blackStretches } from "../../lib/cut/blackScan.ts";

const report = (lines: string): string => `Input #0, mov,mp4, from 'cut.mp4':\n  Stream #0:0[0x1](und): Video: h264 (High), yuv420p, 832x448, 24 fps\n${lines}`;

describe("the black scan's parameters and sentence", () => {
  it("spells out its minimum and pixel threshold, and runs them with no shell", () => {
    expect(BLACK_MIN_S).toBe(0.1);
    expect(BLACK_PIX_TH).toBe(0.1);
    expect(BLACK_FILTER).toBe("blackdetect=d=0.1:pix_th=0.10");
    expect(blackScanArgs("/c/cut.mp4")).toEqual(["-hide_banner", "-nostdin", "-nostats", "-i", "/c/cut.mp4", "-an", "-vf", "blackdetect=d=0.1:pix_th=0.10", "-f", "null", "-"]);
  });

  it("names each stretch, or none, and never reads an empty report as clean", () => {
    const planted = report("[blackdetect @ 0x1] black_start:10 black_end:11 black_duration:1\n[blackdetect @ 0x1] black_start:30 black_end:30.5 black_duration:0.5");
    expect(blackStretches(planted)).toEqual([{ startS: 10, seconds: 1 }, { startS: 30, seconds: 0.5 }]);
    expect(blackScanNote(planted)).toBe("black scan (blackdetect=d=0.1:pix_th=0.10): black 1.00 s from 10.00 s, black 0.50 s from 30.00 s");
    expect(blackScanNote(report(""))).toBe("black scan (blackdetect=d=0.1:pix_th=0.10): none");
    expect(blackScanNote("")).toBe("black scan (blackdetect=d=0.1:pix_th=0.10): unmeasured");
    expect(blackScanNote(undefined, "ffmpeg exited 1")).toBe("black scan (blackdetect=d=0.1:pix_th=0.10): unmeasured: ffmpeg exited 1");
  });
});

describe("the planted cases, for real", () => {
  const bins = binsFrom(process.env);
  const hasFfmpeg = spawnSync(bins.ffmpeg, ["-version"], { windowsHide: true }).status === 0;
  const dir = mkdtempSync(path.join(os.tmpdir(), "gt-black-scan-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** A 4 s picture with black planted over [from, to), then the Front Row Job's grade (temporal noise) over all of it. */
  const film = (name: string, black?: readonly [number, number]): string => {
    const out = path.join(dir, name);
    const plant = black === undefined ? "" : `drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='gte(t,${black[0]})*lt(t,${black[1]})',`;
    const r = spawnSync(bins.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x176:rate=24:duration=4", "-vf", `${plant}eq=contrast=1.04:saturation=0.92,noise=alls=3:allf=t+u`, "-c:v", "libx264", "-pix_fmt", "yuv420p", out], { windowsHide: true });
    expect(r.status, r.stderr?.toString()).toBe(0);
    return out;
  };
  const scan = (file: string, args: readonly string[]): string => spawnSync(bins.ffmpeg, [...args], { windowsHide: true }).stderr.toString("utf8");
  const bare = (file: string): readonly string[] => ["-hide_banner", "-nostdin", "-nostats", "-i", file, "-an", "-vf", "blackdetect", "-f", "null", "-"];

  it.skipIf(!hasFfmpeg)("reports a planted 1.0 s and 0.5 s black that the bare filter misses, and nothing on the clean film (skipped when FFMPEG does not resolve)", () => {
    const one = film("one.mp4", [1, 2]);
    const half = film("half.mp4", [2.5, 3]);
    const clean = film("clean.mp4");
    // Before: the filter named bare (music-clip's procedure as written) reports neither insert.
    expect(blackStretches(scan(one, bare(one)))).toEqual([]);
    expect(blackStretches(scan(half, bare(half)))).toEqual([]);
    // After: the spelled-out scan reports each, and still nothing on the clean film.
    expect(blackScanNote(scan(one, blackScanArgs(one)))).toBe("black scan (blackdetect=d=0.1:pix_th=0.10): black 1.00 s from 1.00 s");
    expect(blackScanNote(scan(half, blackScanArgs(half)))).toBe("black scan (blackdetect=d=0.1:pix_th=0.10): black 0.50 s from 2.50 s");
    expect(blackScanNote(scan(clean, blackScanArgs(clean)))).toBe("black scan (blackdetect=d=0.1:pix_th=0.10): none");
  }, 60_000);

  it.skipIf(hasFfmpeg)("no ffmpeg on this box: the planted cases are skipped", () => {
    expect(hasFfmpeg).toBe(false);
  });
});
