// ALBUM LOOKS - the placed light and weather an album's fixed picture gets
// (compositor `SceneFx`), by name. Client-safe: data only.
//
// A look belongs to ONE picture. Its coordinates are fractions of that
// picture (x across, y down; radii against its height), measured once off the
// still, so a look is only as good as the picture beside it: an album that
// reuses its cover for every track (`--still`) reuses the look; a generated
// still per track would need the positions found again.

import type { SceneFx } from "./compositor";
import { CUT_AND_PASTE_EDGES, CUT_AND_PASTE_PIECES } from "./cutAndPaste";

export type MvLookId = "siren-rain" | "garage-red" | "arch-lyre" | "ring-lyre" | "clean" | "cut-and-paste" | "paste-pulse";

/** No placed light and no dust: the still and the edge light that swells with the low band, nothing else. The
 *  owner, 2026-11-23: music visualizers "with gpt image generation without sparkle effects". It has no
 *  coordinates, so unlike the other looks it fits ANY picture - a generated still per track included. */
const CLEAN: SceneFx = { intensity: 1, dust: 0 };

/** Misu Vol 2 cover: a siren singing on rain-wet temple steps, two braziers
 *  beside her, ghostly kithara / aulos / frame drum over the sea, moon upper
 *  right. Measured off the 2048x1136 cover on 2026-10-14. */
const SIREN_RAIN: SceneFx = {
  // 2026-10-14: the operator asked for 20% more swing on the beat.
  intensity: 1.2,
  rain: {
    count: 320,
    angleDeg: 8,
    lengthPx: 38,
    hue: 212,
    warmZones: [
      { x: 0.185, y: 0.28, r: 0.16 },
      { x: 0.358, y: 0.38, r: 0.14 },
    ],
  },
  fires: [
    { x: 0.185, y: 0.27, r: 0.1, sparks: 26 },
    { x: 0.358, y: 0.374, r: 0.09, sparks: 22 },
  ],
  threads: {
    from: { x: 0.315, y: 0.149 },
    to: [
      { x: 0.575, y: 0.207 },
      { x: 0.675, y: 0.225 },
      { x: 0.818, y: 0.266 },
    ],
    count: 42,
    hue: 208,
  },
  glows: [
    { x: 0.575, y: 0.207, r: 0.13, hue: 212, lagFrames: 0 },
    { x: 0.675, y: 0.225, r: 0.1, hue: 206, lagFrames: 5 },
    { x: 0.818, y: 0.266, r: 0.14, hue: 214, lagFrames: 10 },
  ],
  moon: { x: 0.8975, y: 0.113, r: 0.05 },
  glints: {
    rects: [
      { x0: 0.05, y0: 0.66, x1: 0.45, y1: 0.98 },
      { x0: 0.45, y0: 0.62, x1: 0.9, y1: 0.98 },
      { x0: 0.7, y0: 0.6, x1: 1, y1: 0.88 },
    ],
    count: 90,
    warmBelowX: 0.42,
  },
};

/** Misu Vol 3 cover: a keyboardist in a dark Tokyo garage beside a black
 *  sports car, taillights in haze and on a wet floor, red light streaming from
 *  the keys into ghostly guitar, bass and violin players. Near-monochrome
 *  crimson; the upper right is black on purpose, for the title. Measured off
 *  the 2048x1136 cover on 2026-10-15. */
const GARAGE_RED: SceneFx = {
  intensity: 1,
  // Three waves of build: the swing runs from 0.85 in the sparse opening to
  // 1.3 where the fullest motif and the heaviest kick land.
  arc: { smoothS: 20, lo: 0.85, hi: 1.3 },
  particleHue: 355,
  // Measured 2026-10-15 on a 15 s clip of this look: crf 30 smooths the
  // floor haze, crf 24 keeps it; 25 is the middle at about 30 MB a track.
  crf: 25,
  lamps: {
    points: [
      { x: 0.038, y: 0.48 },
      { x: 0.059, y: 0.484 },
      { x: 0.172, y: 0.484 },
      { x: 0.198, y: 0.478 },
    ],
    r: 0.045,
    hue: 0,
  },
  reflect: {
    hue: 358,
    streaks: [
      { x: 0.045, y: 0.68, w: 0.05, h: 0.3, band: "low" },
      { x: 0.185, y: 0.7, w: 0.07, h: 0.28, band: "low" },
      { x: 0.62, y: 0.78, w: 0.12, h: 0.2, band: "mid" },
      { x: 0.76, y: 0.78, w: 0.12, h: 0.2, band: "mid" },
      { x: 0.9, y: 0.78, w: 0.12, h: 0.2, band: "high" },
    ],
  },
  threads: {
    from: { x: 0.322, y: 0.458 },
    to: [
      { x: 0.6, y: 0.45 },
      { x: 0.745, y: 0.42 },
      { x: 0.89, y: 0.4 },
    ],
    count: 46,
    hue: 0,
    lift: 0,
    l: 60,
  },
  glows: [
    { x: 0.615, y: 0.4, r: 0.1, hue: 0, lagFrames: 0, l: 56 },
    { x: 0.75, y: 0.38, r: 0.09, hue: 0, lagFrames: 5, l: 56 },
    { x: 0.895, y: 0.38, r: 0.1, hue: 0, lagFrames: 10, l: 56 },
  ],
  smoke: { y0: 0.56, y1: 0.7, count: 38, hue: 350 },
  glints: { rects: [{ x0: 0, y0: 0.7, x1: 1, y1: 0.98 }], count: 40, warmBelowX: 0, hue: 355 },
  beacons: [
    { x: 0.135, y: 0.31, r: 0.03, hue: 28, l: 65, a: 0.22, rate: 0.35 },
    { x: 0.25, y: 0.25, r: 0.035, hue: 0, l: 85, a: 0.12, rate: 0.5 },
    { x: 0.125, y: 0.13, r: 0.05, hue: 0, l: 90, a: 0.1, rate: 0.9 },
  ],
};

/** Misu Vol 3 trial A: a woman with a lyre at the foot of a crimson hall,
 *  robots with red eyes reclining at a long table, a glowing triangle in the
 *  pointed arch at the far end. The picture already paints sparks leaving the
 *  strings, fanning right and down; the stream carries them on. Measured off
 *  the 2752x1536 picture on 2026-10-30. The operator asked for 50% more beat
 *  swing than the plain triage render, and red edge light, not cyan-white. */
const ARCH_LYRE: SceneFx = {
  intensity: 1.5,
  bloomRgb: [255, 60, 50],
  particleHue: 0,
  dust: 0.4,
  crf: 25,
  streams: [
    { from: { x0: 0.255, y0: 0.62, x1: 0.285, y1: 0.8 }, to: { x0: 0.29, y0: 0.64, x1: 0.34, y1: 0.86 }, count: 60, hue: 4, hueTo: 356, l: 60, lifeS: [2.5, 5], sizePx: 2.2 },
    { from: { x0: 0.26, y0: 0.7, x1: 0.29, y1: 0.8 }, to: { x0: 0.28, y0: 0.8, x1: 0.36, y1: 0.88 }, count: 28, hue: 0, l: 55, lifeS: [3.5, 6], sizePx: 1.6 },
  ],
  glows: [
    { x: 0.511, y: 0.355, r: 0.14, hue: 0, lagFrames: 0, l: 52 },
    { x: 0.513, y: 0.12, r: 0.08, hue: 355, lagFrames: 6, l: 50 },
  ],
  lamps: {
    points: [
      { x: 0.105, y: 0.43 }, { x: 0.2125, y: 0.463 }, { x: 0.3, y: 0.48 },
      { x: 0.69, y: 0.487 }, { x: 0.79, y: 0.463 }, { x: 0.927, y: 0.448 },
    ],
    r: 0.018,
    hue: 0,
  },
  reflect: {
    hue: 358,
    streaks: [
      { x: 0.515, y: 0.6, w: 0.05, h: 0.12, band: "low" },
      { x: 0.515, y: 0.8, w: 0.04, h: 0.15, band: "mid" },
    ],
  },
  beacons: [
    { x: 0.032, y: 0.27, r: 0.02, hue: 5, l: 60, a: 0.25, rate: 0.4 },
    { x: 0.977, y: 0.255, r: 0.02, hue: 5, l: 60, a: 0.25, rate: 0.45 },
  ],
};

/** Misu Vol 3 trial B: a woman with a lyre seen from behind in a dark round
 *  hall, armoured figures reclining on couches, kneeling attendants with red
 *  glasses, an obsidian ring hung overhead. The picture already paints one
 *  column of sparks falling from above the ring through it onto the strings,
 *  violet-white at the top and red below; the stream carries it down.
 *  Measured off the 3584x2016 picture on 2026-10-30; 50% more beat swing and
 *  red edge light, as for trial A. */
const RING_LYRE: SceneFx = {
  // The operator's pick for the album (2026-10-30, over arch-lyre). Its
  // second pass: the picture a quarter darker at rest and 30% more swing on
  // top of trial A/B's 1.5, so the red reads as the beat's light; the streams
  // at half their trial speed (twice the life over the same path).
  intensity: 1.95,
  dim: 0.25,
  bloomRgb: [255, 70, 80],
  particleHue: 355,
  dust: 0.4,
  crf: 25,
  streams: [
    { from: { x0: 0.5, y0: 0.06, x1: 0.516, y1: 0.12 }, to: { x0: 0.488, y0: 0.64, x1: 0.552, y1: 0.76 }, count: 110, hue: 265, hueTo: 355, l: 66, lifeS: [6, 12], sizePx: 2, sway: 0.004 },
    { from: { x0: 0.503, y0: 0.04, x1: 0.513, y1: 0.1 }, to: { x0: 0.495, y0: 0.32, x1: 0.525, y1: 0.4 }, count: 30, hue: 260, hueTo: 280, l: 75, lifeS: [4, 7], sizePx: 1.6, sway: 0.003 },
  ],
  glows: [
    { x: 0.5, y: 0.29, r: 0.2, hue: 265, lagFrames: 0, l: 60 },
    { x: 0.52, y: 0.7, r: 0.08, hue: 355, lagFrames: 4, l: 52 },
  ],
  lamps: {
    points: [{ x: 0.0925, y: 0.684 }, { x: 0.245, y: 0.702 }, { x: 0.8825, y: 0.702 }],
    r: 0.035,
    hue: 355,
  },
  reflect: {
    hue: 356,
    streaks: [
      { x: 0.0925, y: 0.75, w: 0.03, h: 0.15, band: "low" },
      { x: 0.245, y: 0.76, w: 0.03, h: 0.15, band: "low" },
      { x: 0.8825, y: 0.76, w: 0.03, h: 0.15, band: "mid" },
    ],
  },
  beacons: [
    { x: 0.145, y: 0.555, r: 0.015, hue: 0, l: 60, a: 0.3, rate: 0.3 },
    { x: 0.288, y: 0.56, r: 0.015, hue: 0, l: 60, a: 0.3, rate: 0.35 },
    { x: 0.673, y: 0.565, r: 0.015, hue: 0, l: 60, a: 0.3, rate: 0.32 },
    { x: 0.84, y: 0.555, r: 0.015, hue: 0, l: 60, a: 0.3, rate: 0.38 },
  ],
};

/** Music Vol 3 cover (90s hip hop): a black-and-white photocopy collage taped to paper - a violin on a torn red
 *  shape, hands on piano keys, a tenement, milk crates of records, a torn blank strip. The owner picked it on
 *  2026-11-26 over nine others, in the round that asked for a moving element that is not light or sparks: the
 *  five pasted pieces step on the kicks and snares and hold between them, like stop-motion on twos. No edge
 *  light and no dust (intensity 0, dust 0): the paper is the only thing that moves. The arc lets the fullest
 *  passages step wider than the sparse ones. */
const CUT_AND_PASTE: SceneFx = {
  intensity: 0,
  dust: 0,
  arc: { smoothS: 12, lo: 0.8, hi: 1.25 },
  // Toner grain and paper tooth are the picture; the default crf 30 smears them.
  crf: 24,
  cutouts: { pieces: CUT_AND_PASTE_PIECES },
};

/** Music Vol 3 cover, the second try (owner, 2026-11-26, on the stepped pieces: "the movement does not look very
 *  good ... make the images stable, creating a pulse visualization from center of the screen where we would
 *  control the movement and add new element compliment the artstyle"). Nothing in the picture moves. Every kick
 *  sends a wave of toner-black halftone out from the centre, every snare one of tomato red at its own screen
 *  angle, printed on the backing paper and passing BEHIND the five pasted pieces; the violin stands on the
 *  centre, so the waves leave from behind it. No edge light, no dust. */
const PASTE_PULSE: SceneFx = {
  intensity: 0,
  dust: 0,
  // Halftone dots are fine detail in motion. Measured 2026-11-26 on 22 s of this look (pre-chorus into chorus):
  // crf 23 made 15.3 MB, 26 made 11.2 MB, 28 made 9.1 MB, the dots crisp at all three and the paper's grain
  // softer at each step. 26 is about 100 MB for a 3:25 track.
  crf: 26,
  pulse: { x: 0.493, y: 0.5, over: CUT_AND_PASTE_EDGES },
};

export const MV_LOOKS: Record<MvLookId, SceneFx> = { "siren-rain": SIREN_RAIN, "garage-red": GARAGE_RED, "arch-lyre": ARCH_LYRE, "ring-lyre": RING_LYRE, clean: CLEAN, "cut-and-paste": CUT_AND_PASTE, "paste-pulse": PASTE_PULSE };

/** What a look draws, in one sentence for the YouTube text turn - the
 *  picture, never the music. Without it the turn describes the generic
 *  visualizer (measured 2026-10-14: "particles and one glowing element" under
 *  a rain-and-braziers video). */
export const MV_LOOK_NOTES: Record<MvLookId, string> = {
  clean: "one still picture made for the track, with a soft edge light that swells with the beat; no particles or effects",
  "paste-pulse":
    "the album's own cover art: a black-and-white photocopy collage taped to paper - a violin on torn red, hands on piano keys, a tenement block, milk crates of records - held still while waves of halftone ink, black on the kick and red on the snare, spread from behind the violin across the paper; no light effects",
  "cut-and-paste":
    "the album's own cover art: a black-and-white photocopy collage taped to paper - a violin on torn red, hands on piano keys, a tenement block, milk crates of records - whose cut-out pieces shift on every kick and snare and hold still between them, like stop-motion; no light effects",
  "siren-rain":
    "the album's own cover art: a siren singing on rain-wet marble temple steps beside a night sea, with falling rain, flickering braziers and pale blue light carried from her voice to ghostly ancient instruments; the light swells with the track",
  "garage-red":
    "the album's own cover art: a keyboardist in a dark Tokyo garage beside a black sports car, red taillight glow in the haze and on the wet floor, red light trails shaping ghostly guitar, bass and violin players; the light builds with the track",
  "arch-lyre":
    "the album's own cover art: a woman playing a lyre at the foot of a crimson hall where robots with red eyes recline at a long table under a glowing triangle in a pointed arch; red sparks drift off the strings and the light swells with the track",
  "ring-lyre":
    "the album's own cover art: a woman playing a lyre in a dark round hall of reclining armoured figures and kneeling attendants, a column of violet sparks falling from a hanging obsidian ring onto the strings and turning red; the light swells with the track",
};
export const MV_LOOK_IDS = Object.keys(MV_LOOKS) as MvLookId[];
// Own keys only: `in` also answers for "toString", "constructor" and every other
// name an object inherits, and the caller then reads MV_LOOKS[name] as a look.
export const isLookId = (v: unknown): v is MvLookId => typeof v === "string" && Object.hasOwn(MV_LOOKS, v);
