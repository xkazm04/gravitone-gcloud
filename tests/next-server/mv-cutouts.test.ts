// THE COMPOSITOR'S TWO ELEMENTS THAT ARE NOT LIGHT (lib/sound/mv/compositor.ts). CUT-OUTS: the collage look's
// pieces step on the track's hits and hold between them. THE PULSE: the picture stays still and every hit sends a
// wave of halftone ink out from one point. Their pure halves are pinned here: which onsets are hits, where a piece
// stands at a frame, which waves are alive and how much ink stands at a distance. No browser, no canvas: cutting
// the pieces off the poster and printing the dots are the render page's and are looked at in frames.

import { describe, expect, it } from "vitest";

import { cutoutHits, cutoutPose, pulseHits, pulseInkAt, pulseWaves, type CutoutFx, type PulseFx } from "../../lib/sound/mv/compositor.ts";
import { MV_LOOKS } from "../../lib/sound/mv/looks.ts";

const FX: CutoutFx = { pieces: [] };
const band = (n: number, at: Record<number, number>): number[] => Array.from({ length: n }, (_, i) => at[i] ?? 0);

describe("cutoutHits", () => {
  it("makes a kick of an onset the low band answers and a snare of one only the flux marks", () => {
    const hits = cutoutHits([10, 30, 50], band(80, { 10: 0.5, 30: 0.9, 50: 0.3 }), band(80, { 11: 0.8, 30: 0.2 }), 30, FX);
    // 10: the low band peaks a frame after the attack -> kick. 30: flux only -> snare. 50: neither -> not a step.
    expect(hits.frames).toEqual([10, 30]);
    expect(hits.sign).toEqual([1, -1]);
    expect(hits.power.every((p) => p >= 0.6 && p <= 1)).toBe(true);
  });

  it("takes a roll as one move: an onset inside the gap after a step is dropped", () => {
    const low = band(80, { 10: 0.9, 13: 0.9, 16: 0.9, 40: 0.9 });
    expect(cutoutHits([10, 13, 16, 40], band(80, {}), low, 30, FX).frames).toEqual([10, 40]);
    expect(cutoutHits([10, 13, 16, 40], band(80, {}), low, 30, { ...FX, gapS: 0.05 }).frames).toEqual([10, 13, 16, 40]);
  });

  it("finds no step in a track with no onsets", () => {
    expect(cutoutHits([], [], [], 30, FX)).toEqual({ frames: [], sign: [], power: [], only: [] });
  });

  it("moves one soft piece at a time on a quiet onset, and only where no drum is near", () => {
    const piece = { poly: [0, 0, 1, 0, 1, 1], dx: 0, dy: 0, rot: 0 };
    const fx: CutoutFx = { pieces: [piece, { ...piece, soft: true }, { ...piece, soft: true }] };
    // quiet onsets at 30, 90, 150, 210; one kick at 400 with a quiet onset 10 frames before it
    const flux = band(500, { 30: 0.2, 90: 0.2, 150: 0.2, 210: 0.2, 390: 0.2, 400: 0.3 });
    const hits = cutoutHits([30, 90, 150, 210, 390, 400], flux, band(500, { 400: 0.9 }), 30, fx);
    expect(hits.frames).toEqual([30, 90, 150, 210, 400]);
    expect(hits.only).toEqual([1, 2, 1, 2, -1]); // each soft piece in its turn; the kick moves them all
    expect(hits.sign).toEqual([1, 1, -1, -1, 1]); // and each the other way on its own next turn
    // with no soft piece in the picture a quiet onset is nothing
    expect(cutoutHits([30, 90], flux, band(500, {}), 30, FX).frames).toEqual([]);
  });
});

describe("cutoutPose", () => {
  const hits = { frames: [30, 60], sign: [1, -1], power: [1, 1], only: [-1, -1] };

  it("rests before the first hit", () => {
    expect(cutoutPose(hits, 29, 30)).toEqual({ n: -1, amount: 0 });
  });

  it("lands hard for one drawing, then holds the same pose until the next hit", () => {
    const land = cutoutPose(hits, 30, 30).amount;
    const held = cutoutPose(hits, 32, 30).amount;
    expect(cutoutPose(hits, 31, 30).amount).toBe(land);
    expect(land).toBeGreaterThan(held);
    for (let f = 33; f < 60; f++) expect(cutoutPose(hits, f, 30).amount).toBe(held);
  });

  it("steps the other way on a snare", () => {
    expect(cutoutPose(hits, 40, 30).amount).toBeGreaterThan(0);
    expect(cutoutPose(hits, 70, 30).amount).toBeLessThan(0);
  });

  it("is a function of the frame alone: a seek lands where a walk does", () => {
    const walked = Array.from({ length: 200 }, (_, f) => cutoutPose(hits, f, 30).amount);
    for (const f of [199, 3, 61, 30, 150]) expect(cutoutPose(hits, f, 30).amount).toBe(walked[f]);
  });

  it("leaves a piece where it stood when a quiet step moves another", () => {
    const quiet = { frames: [30, 60, 90], sign: [1, 1, -1], power: [1, 0.5, 0.5], only: [-1, 1, 2] };
    const held = cutoutPose(quiet, 40, 30, 99, 0);
    expect(cutoutPose(quiet, 100, 30, 99, 0)).toEqual(held); // piece 0: still on the drum hit
    expect(cutoutPose(quiet, 100, 30, 99, 1).n).toBe(1); // piece 1: on its own quiet step
    expect(cutoutPose(quiet, 100, 30, 99, 2).n).toBe(2);
    expect(cutoutPose(quiet, 100, 30, 99, 2).amount).toBeLessThan(0);
  });

  it("walks back to rest on twos once left alone, and stays there", () => {
    const restS = 1;
    const at = (f: number) => Math.abs(cutoutPose(hits, f, 30, restS).amount);
    expect(at(60 + 30)).toBe(at(60 + 10)); // held through the rest time
    expect(at(60 + 34)).toBeLessThan(at(60 + 30));
    expect(at(60 + 35)).toBe(at(60 + 34)); // one drawing is two frames
    expect(at(60 + 61)).toBe(0);
    expect(at(60 + 400)).toBe(0);
  });
});

describe("the cut-and-paste look", () => {
  const look = MV_LOOKS["cut-and-paste"];

  it("moves paper and nothing else: no edge light, no dust", () => {
    expect(look.intensity).toBe(0);
    expect(look.dust).toBe(0);
    expect(look.cutouts?.pieces.length).toBe(5);
    // the instruments in the picture answer the passages with no kit
    expect(look.cutouts?.pieces.filter((p) => p.soft).length).toBe(2);
  });

  it("keeps every outline inside the picture and every swing inside its paper margin", () => {
    const hi = look.arc?.hi ?? 1;
    for (const p of look.cutouts!.pieces) {
      expect(p.poly.length % 2).toBe(0);
      expect(p.poly.length).toBeGreaterThanOrEqual(6);
      expect(p.poly.every((v) => v >= 0 && v <= 1)).toBe(true);
      // The worst an edge travels on a 1080-high frame: the hardest landing (1.3), the piece's own share (1.2) and
      // the arc's top, as a slide plus the turn at the far side or end of the outline. The paper margin is 26 px
      // of the 941-high picture, ~30 px here; past it the copy left in the still shows as a second edge.
      const ys = p.poly.filter((_, i) => i % 2 === 1);
      const xs = p.poly.filter((_, i) => i % 2 === 0);
      const half = Math.max(((Math.max(...xs) - Math.min(...xs)) * 1920) / 2, ((Math.max(...ys) - Math.min(...ys)) * 1080) / 2);
      const worst = 1.3 * 1.2 * hi;
      const slide = Math.hypot(p.dx, p.dy) * 1080 * worst;
      const turn = half * Math.sin((Math.abs(p.rot) * worst * Math.PI) / 180);
      expect(slide + turn).toBeLessThan(30);
    }
  });
});

describe("the pulse", () => {
  const fx: PulseFx = { x: 0.5, y: 0.5 };
  const hits = { frames: [30, 45, 300], sign: [1, -1, 1], power: [1, 1, 0.8], only: [-1, -1, 0] };

  it("answers a passage with no drum too: a quiet onset is a hit of its own", () => {
    const h = pulseHits([30, 200], band(300, { 30: 0.2, 200: 0.3 }), band(300, { 200: 0.9 }), 30, fx);
    expect(h.frames).toEqual([30, 200]);
    expect(h.only).toEqual([0, -1]);
  });

  it("is still before the first hit and again once the last wave has died", () => {
    expect(pulseWaves(hits, 29, 30)).toEqual([]);
    expect(pulseWaves(hits, 45 + 51, 30)).toEqual([]); // 1.7 s after the snare
  });

  it("prints a kick in the first ink and a snare in the second, and a quiet onset fainter in the first", () => {
    const w = pulseWaves(hits, 50, 30);
    expect(w.map((v) => v.ink)).toEqual([1, 0]); // newest first: the snare at 45, the kick at 30
    const quiet = pulseWaves(hits, 310, 30);
    expect(quiet).toHaveLength(1);
    expect(quiet[0]!.ink).toBe(0);
    expect(quiet[0]!.power).toBeCloseTo(0.8 * 0.6);
  });

  it("moves a wave out at its speed and by nothing else: the crest is at speed x age", () => {
    for (const frame of [36, 45, 60]) {
      const waves = pulseWaves(hits, frame, 30).filter((v) => v.ink === 0);
      const crest = 0.62 * ((frame - 30) / 30);
      const at = (d: number) => pulseInkAt(waves, 0, d, fx);
      expect(at(crest)).toBeGreaterThan(at(crest + 0.02));
      expect(at(crest)).toBeGreaterThan(at(crest - 0.05));
      expect(at(crest + 0.05)).toBe(0); // nothing ahead of the short front
      expect(at(crest - 0.2)).toBe(0); // nothing behind the tail
    }
  });

  it("fades a wave as it ages and never prints more than a full dot", () => {
    const young = pulseInkAt(pulseWaves(hits, 33, 30), 0, 0.62 * 0.1, fx);
    const old = pulseInkAt(pulseWaves(hits, 75, 30), 0, 0.62 * 1.5, fx);
    expect(old).toBeLessThan(young);
    expect(pulseInkAt(pulseWaves(hits, 33, 30), 0, 0.62 * 0.1, { ...fx, gain: 50 })).toBe(1);
  });

  it("is a function of the frame alone: a seek lands where a walk does", () => {
    const walked = Array.from({ length: 120 }, (_, f) => pulseInkAt(pulseWaves(hits, f, 30), 0, 0.3, fx));
    for (const f of [119, 31, 77, 44]) expect(pulseInkAt(pulseWaves(hits, f, 30), 0, 0.3, fx)).toBe(walked[f]);
  });

  it("the paste-pulse look moves no piece: ink on the paper, behind all five, no light", () => {
    const look = MV_LOOKS["paste-pulse"];
    expect(look.cutouts).toBeUndefined();
    expect(look.intensity).toBe(0);
    expect(look.dust).toBe(0);
    expect(look.pulse?.over?.length).toBe(5);
    for (const poly of look.pulse!.over!) {
      expect(poly.length % 2).toBe(0);
      expect(poly.every((v) => v >= 0 && v <= 1)).toBe(true);
    }
  });
});
