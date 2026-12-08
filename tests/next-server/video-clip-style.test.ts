import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { __resetVideoBudget } from "../../lib/imaging/video/budget.ts";
import { composeClipPrompt, readClip, setVideoAdapterForTests, startClip } from "../../lib/imaging/video/clips.ts";
import { MAX_VIDEO_PROMPT_CHARS, type VideoAdapter } from "../../lib/imaging/video/leonardo.ts";
import type { VideoClipRequest } from "../../lib/imaging/video/types.ts";

// A clip's prompt is its motion sentence, then the project's look: the motion is never cut, the
// style gives way first and the record says so, and a project with no look sends the motion alone.

const MOTION = "The drifting shape eases slowly to the right while the ground holds still.";
const STYLE = "Flat ink on paper. A single kettle. Strict three-colour palette: ink (#111111) as the dominant background, paper (#eeeeee) for the objects. Matte finish.";
const IMAGE = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");

describe("composeClipPrompt", () => {
  it("with a look: the motion, then the whole style block", () => {
    const c = composeClipPrompt(MOTION, STYLE);
    expect(c.prompt).toBe(`${MOTION} ${STYLE}`);
    expect(c.style).toEqual({ sent: STYLE, trimmed: false });
  });

  it("with no look: the motion alone, nothing invented", () => {
    for (const none of [undefined, "", "   "]) expect(composeClipPrompt(MOTION, none)).toEqual({ prompt: MOTION, style: { sent: null, trimmed: false } });
  });

  it("over the cap: the style is cut at a sentence end, the motion is whole, and the cut is named", () => {
    const motion = "m".repeat(MAX_VIDEO_PROMPT_CHARS - 60);
    const c = composeClipPrompt(motion, STYLE);
    expect(c.prompt.startsWith(motion)).toBe(true);
    expect(c.prompt.length).toBeLessThanOrEqual(MAX_VIDEO_PROMPT_CHARS);
    expect(c.style).toEqual({ sent: "Flat ink on paper. A single kettle.", trimmed: true });
  });

  it("no room for one whole sentence: the style is dropped entirely and the drop is named", () => {
    const motion = "m".repeat(MAX_VIDEO_PROMPT_CHARS - 5);
    expect(composeClipPrompt(motion, STYLE)).toEqual({ prompt: motion, style: { sent: null, trimmed: true } });
    expect(composeClipPrompt("m".repeat(MAX_VIDEO_PROMPT_CHARS), STYLE).prompt).toHaveLength(MAX_VIDEO_PROMPT_CHARS);
  });
});

describe("startClip with a look", () => {
  let dir = "";
  const keep: Record<string, string | undefined> = {};
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "gt-clip-style-"));
    for (const k of ["CLIP_STORE_DIR", "SPEND_STORE", "GRAVITONE_STORE_PATH"]) keep[k] = process.env[k];
    process.env["CLIP_STORE_DIR"] = path.join(dir, "clips");
    process.env["SPEND_STORE"] = "memory";
    process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "k.sqlite");
    __resetVideoBudget();
  });
  afterEach(() => setVideoAdapterForTests(null));
  afterAll(() => {
    for (const [k, v] of Object.entries(keep)) if (v === undefined) delete process.env[k];
    else process.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  });

  async function run(over: Partial<VideoClipRequest> & { style?: string }) {
    const prompts: string[] = [];
    const adapter: VideoAdapter = {
      id: "fake",
      configured: () => true,
      async render(input, onAccepted) {
        prompts.push(input.prompt);
        await onAccepted({ vendorJobId: "gen-1", costUsd: 0.5, costBasis: "estimated" });
        return { kind: "done", bytes: new Uint8Array(64) };
      },
    };
    setVideoAdapterForTests(adapter);
    const started = await startClip({ projectId: "pr-style", image: IMAGE, mime: "image/png", motion: MOTION, durationS: 5, aspect: "16:9", model: "hailuo-03", ...over });
    const rec = await started.done;
    return { prompts, rec: (await readClip(started.clipId)) ?? rec };
  }

  it("sends motion then style; the record keeps the bare motion and the style as sent", async () => {
    const { prompts, rec } = await run({ style: STYLE });
    expect(prompts).toEqual([`${MOTION} ${STYLE}`]);
    expect(rec.motion).toBe(MOTION);
    expect((rec as { style?: unknown }).style).toEqual({ sent: STYLE, trimmed: false });
  });

  it("no look: the motion alone and no style on the record", async () => {
    const { prompts, rec } = await run({});
    expect(prompts).toEqual([MOTION]);
    expect("style" in rec).toBe(false);
  });

  it("over the cap: the record names the trim", async () => {
    const motion = "m".repeat(MAX_VIDEO_PROMPT_CHARS - 60);
    const { prompts, rec } = await run({ motion, style: STYLE });
    expect(prompts[0]?.startsWith(motion)).toBe(true);
    expect((rec as { style?: unknown }).style).toEqual({ sent: "Flat ink on paper. A single kettle.", trimmed: true });
  });
});
