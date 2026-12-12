// /music-clip worlds.mts assemble: the joined film measured against its plan (registry technique
// join-measured-against-its-parts). The planted case is the one measured on Lynx 2026-12-12: a copy join of a
// 1280x704 part into an 832x448 film exited 0 with 496 frames, 20.667 s of picture and sound, and 248 frames at a
// size the header did not declare; a 15 s master under a 20.667 s film exited 0 with the sound 5.667 s short.

import { describe, expect, it } from "vitest";

import { filmMismatch } from "../../pipeline/music-clip/worlds.mts";

const PLAN = { fps: 24, width: 832, height: 448, durationS: 20.666667, totalFrames: 496 };
const probe = (v: { width?: number; height?: number; duration?: string; frames?: number }, audio?: string): string =>
  JSON.stringify({
    streams: [
      { codec_type: "video", width: v.width ?? 832, height: v.height ?? 448, ...(v.duration === undefined ? {} : { duration: v.duration }), ...(v.frames === undefined ? {} : { nb_read_packets: String(v.frames) }) },
      ...(audio === undefined ? [] : [{ codec_type: "audio", duration: audio }]),
    ],
  });

describe("the joined film against its plan", () => {
  it("passes the Front Row Job join: 496 frames, 20.667 s of picture and of sound, 832x448", () => {
    expect(filmMismatch(PLAN, probe({ duration: "20.666667", frames: 496 }, "20.666667"))).toEqual([]);
  });

  it("refuses sound that ends 5.667 s early", () => {
    expect(filmMismatch(PLAN, probe({ duration: "20.666667", frames: 496 }, "15.000000"))).toEqual(["sound runs 15.000 s, the plan 20.667 s"]);
  });

  it("refuses a dropped frame, a picture a frame and a half long, and a size the plan did not ask for", () => {
    expect(filmMismatch(PLAN, probe({ width: 1280, height: 704, duration: "20.729167", frames: 495 }, "20.666667"))).toEqual([
      "picture holds 495 frames, the plan 496",
      "picture runs 20.729 s, the plan 20.667 s",
      "picture is 1280x704, the plan 832x448",
    ]);
  });

  it("holds a stream it cannot measure as a miss, never a pass", () => {
    expect(filmMismatch(PLAN, probe({}))).toEqual([
      "picture holds unmeasured frames, the plan 496",
      "picture length unmeasured",
      "sound length unmeasured",
    ]);
  });
});
