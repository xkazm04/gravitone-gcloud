// AN FFMPEG FAILURE SAYS WHAT FFMPEG SAID (cut-and-export, direction 10).
//
// Node's message for a failed child is "Command failed: ffmpeg <every arg>" then stderr. The
// ad render kept `message.slice(0, 2000)` of it: on an export with many inputs the argument
// list alone is longer than that, and the reason was cut away. Measured below on a real failing
// invocation (an ffmpeg with forty nonexistent inputs); the new message is the tail of stderr.
//
// Also held: a request the render refused is fatal (invalid / refused), a tool that failed on valid
// input is a vendor failure the worker retries; and no catch-all loses its cause. Real ffmpeg on
// tiny synthetic input only; a temp sound store, blob store, kernel store and export roots.
// No ffmpeg on PATH: skipped locally, a failure under CI.

import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ENV = ["PUBLISH_EXPORTS_DIR", "SOUND_STORE_DIR", "SOUND_LEDGER_PATH", "GRAVITONE_STORE_PATH", "LOCAL_BINARIES", "AD_EXPORT_DIR"] as const;
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const dir = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "gt-tool-failure-"));
  process.env["AD_EXPORT_DIR"] = path.join(d, "ads");
  return d;
});

import { blobStore } from "@gt/kernel/blob";

import { runAdRender, AdRenderError, REAL_AD_RENDER_DEPS, type AdRenderDeps, type AdRenderReceipt } from "../../lib/adRender.ts";
import type { AdRenderRequest } from "../../lib/ads/types.ts";
import { compileCut } from "../../lib/cut/cutDocument.ts";
import { explainerCut } from "../../lib/cut/explainer.ts";
import { runCutExport } from "../../lib/cutExport.ts";
import { ExportError, TOOL_FAILED, TOOL_TAIL, runTool, saidOf } from "../../lib/export/headless.ts";
import { renderFailure } from "../../lib/producers/cut.ts";

function onPath(bin: string): boolean {
  try {
    execFileSync(bin, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
const HAVE_FFMPEG = onPath("ffmpeg");
if (!HAVE_FFMPEG && process.env["CI"]) throw new Error("CI is set and ffmpeg is not on PATH: this test may not skip here");
const ffit = HAVE_FFMPEG ? it : it.skip;

/** Inputs that are not there, under a long path: an argument list well past 2000 characters. */
const MISSING = (n = 40) => ["-hide_banner", ...Array.from({ length: n }, (_, i) => ["-i", path.join(tmpdir(), "gt-no-such-directory-for-the-failure-measurement", `input-number-${i}.mp4`)]).flat(), "-f", "null", "-"];

beforeAll(() => {
  process.env["PUBLISH_EXPORTS_DIR"] = path.join(dir, "exports");
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "sound-ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "store.sqlite");
  process.env["LOCAL_BINARIES"] = "on";
});
afterAll(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe("the message of a failed ffmpeg", () => {
  ffit("measured: the old 2000-character slice kept the argument list and lost the reason; the new one is stderr's tail", async () => {
    const old = await promisify(execFile)("ffmpeg", MISSING(), { maxBuffer: 1 << 26 }).then(
      () => "",
      (e: Error) => e.message,
    );
    const oldKept = old.slice(0, 2000);
    const reason = /No such file or directory/;
    console.log(`[tool-failure] OLD message ${old.length} chars; first 2000 hold the reason: ${reason.test(oldKept)}`);
    expect(old.startsWith("Command failed: ffmpeg")).toBe(true);
    expect(reason.test(oldKept)).toBe(false);

    const thrown = await runTool("ffmpeg", MISSING()).then(
      () => null,
      (e: unknown) => e,
    );
    expect(thrown).toBeInstanceOf(ExportError);
    const e = thrown as ExportError;
    console.log(`[tool-failure] NEW message ${e.message.length} chars: ${JSON.stringify(e.message.slice(0, 160))}`);
    expect(e.code).toBe(TOOL_FAILED);
    expect(e.message).toMatch(reason);
    expect(e.message).toMatch(/^ffmpeg exited \d+/);
    // stderr names the one input it stopped at; the argument list (the other thirty-nine) is gone.
    expect(e.message).not.toContain("input-number-1.mp4");
    expect(e.message.split("\n").length).toBeLessThanOrEqual(TOOL_TAIL.lines + 1);
    expect(e.message.length).toBeLessThanOrEqual(TOOL_TAIL.chars + 80);
    expect(e.cause).toBeInstanceOf(Error);
  });

  it("a spawn that never started is a tool failure too, naming why", async () => {
    const empty = mkdtempSync(path.join(tmpdir(), "gt-no-path-"));
    const was = { PATH: process.env["PATH"], Path: process.env["Path"] };
    process.env["PATH"] = empty;
    if (process.platform === "win32") process.env["Path"] = empty;
    try {
      const thrown = await runTool("ffmpeg", ["-version"]).then(
        () => null,
        (e: unknown) => e,
      );
      expect(thrown).toBeInstanceOf(ExportError);
      expect((thrown as ExportError).code).toBe(TOOL_FAILED);
      expect((thrown as ExportError).message).toMatch(/^ffmpeg could not run \(ENOENT\)/);
    } finally {
      for (const [k, v] of Object.entries(was)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it("saidOf is the last line, whatever the error", () => {
    expect(saidOf(new ExportError("ffmpeg exited 1:\nfirst\nthe reason", TOOL_FAILED))).toBe("the reason");
    expect(saidOf("plain")).toBe("plain");
  });
});

describe("classification: what the job worker retries", () => {
  it("a refused request is fatal, invalid or refused", () => {
    expect(renderFailure(new ExportError("document is not a cut", "bad-request"))).toEqual({ kind: "fatal", code: "invalid", message: "document is not a cut" });
    expect(renderFailure(new AdRenderError("no such clip", "unknown-clip"))).toEqual({ kind: "fatal", code: "invalid", message: "no such clip" });
    expect(renderFailure(new AdRenderError("bad", "bad-request"))).toMatchObject({ kind: "fatal", code: "invalid" });
    expect(renderFailure(new ExportError("posture", "local-binaries-forbidden"))).toMatchObject({ kind: "fatal", code: "refused" });
    expect(renderFailure(new AdRenderError("posture", "local-binaries-forbidden"))).toMatchObject({ kind: "fatal", code: "refused" });
  });

  it("a tool failure and a browser that would not launch are vendor failures, which retry", () => {
    expect(renderFailure(new ExportError("ffmpeg exited 1:\nsomething", TOOL_FAILED))).toEqual({ kind: "vendor-failure", message: "ffmpeg exited 1:\nsomething" });
    expect(renderFailure(new ExportError("Chromium failed", "playwright-launch-failed"))).toMatchObject({ kind: "vendor-failure" });
  });

  it("an error nobody classified stays an internal defect", () => {
    expect(renderFailure(new Error("boom"))).toEqual({ kind: "fatal", code: "internal", message: "boom" });
  });

  ffit("a real ffmpeg failure on valid arguments reaches the worker as a retry carrying the reason", async () => {
    const out = await runTool("ffmpeg", MISSING(1)).then(
      () => null,
      (e: unknown) => renderFailure(e),
    );
    expect(out).toMatchObject({ kind: "vendor-failure" });
    expect((out as { message: string }).message).toMatch(/No such file or directory/);
  });
});

describe("the ad render's record says which kind of failure it was", () => {
  const queued = (id: string) => ({ exportId: id, projectId: "p1", aspect: "16:9", status: "queued", error: null, durationS: null, createdAt: 1, finishedAt: null, loudness: null, width: null, height: null, encoder: null, hasAudio: null }) as AdRenderReceipt;
  const req = { projectId: "p1", aspect: "16:9", shots: [], endCard: { cta: "Go", line: null, logo: null, holdS: 2 } } as unknown as AdRenderRequest;
  const deps = (renderOverlays: AdRenderDeps["renderOverlays"]): AdRenderDeps => ({ ...REAL_AD_RENDER_DEPS, renderOverlays, resolveMusicFile: async () => "" });
  const quiet = () => [vi.spyOn(console, "warn").mockImplementation(() => {}), vi.spyOn(console, "error").mockImplementation(() => {})];
  const none = { shots: [], musicFile: null };

  it("a refused request is `request`; a tool or an unclassified failure is `tool`", async () => {
    const spies = quiet();
    const refused = await runAdRender(queued("11111111-2222-3333-4444-000000000001"), req, none, deps(async () => { throw new AdRenderError("Sound take t has no audio file", "music-missing"); }));
    const tool = await runAdRender(queued("11111111-2222-3333-4444-000000000002"), req, none, deps(async () => { throw new ExportError("ffmpeg exited 1:\nInvalid argument", TOOL_FAILED); }));
    const other = await runAdRender(queued("11111111-2222-3333-4444-000000000003"), req, none, deps(async () => { throw new Error("overlay page crashed"); }));
    spies.forEach((s) => s.mockRestore());
    expect([refused.status, refused.errorKind]).toEqual(["failed", "request"]);
    expect([tool.status, tool.errorKind, tool.error]).toEqual(["failed", "tool", "ffmpeg exited 1:\nInvalid argument"]);
    expect([other.status, other.errorKind]).toEqual(["failed", "tool"]);
  });

  ffit("the ad's real ffmpeg dep reports the reason, and the stored error holds it", async () => {
    const spies = quiet();
    const inputs = { shots: [{ file: path.join(dir, "no-such-clip.mp4"), trimS: 1, super: null }], musicFile: null } as never;
    const out = await runAdRender(queued("11111111-2222-3333-4444-000000000004"), req, inputs, deps(async () => {}));
    spies.forEach((s) => s.mockRestore());
    expect(out.status).toBe("failed");
    expect(out.errorKind).toBe("tool");
    expect(out.error).toMatch(/No such file or directory/);
    expect(out.error).not.toMatch(/Command failed/);
  });
});

describe("no catch-all loses its cause", () => {
  const cards = [{ id: "c1", section: "s", title: "c1", caption: "five words in this caption", state: "drawn" as const }];

  ffit("a voice take ffmpeg cannot read names what ffmpeg said", async () => {
    const blobs = blobStore(path.join(dir, "blobs"));
    const put = await blobs.put(new TextEncoder().encode("this is a sentence, not audio ".repeat(40)), "audio/wav");
    if (!put.ok) throw put.error;
    const sha = put.value.sha256;
    const take = { seconds: 2, blob: { sha256: sha }, engine: { provider: "elevenlabs", model: "m", mode: "live" as const } };
    const cut = explainerCut({ cards, voice: { text: {}, takes: { "take-c1": take }, byLine: { "line-c1": { active: "take-c1" } } }, targetS: null });
    const r = await runCutExport({ document: compileCut(cut, {}, {}), projectId: "p-tool" });
    const row = r.unreachable.find((u) => u.sha256 === sha);
    expect(row?.why).toMatch(/^take is not audio ffmpeg can read: .+/);
    expect(row?.why).toMatch(/Invalid data found|could not find codec parameters|Error opening|moov atom/i);
  });

  ffit("a take the sound store lost keeps its sentence and carries the store's own error", async () => {
    const cut = explainerCut({ cards, voice: { text: {}, takes: {}, byLine: {} }, targetS: null });
    const bed = { id: "mus-bed", track: "music" as const, label: "bed", startS: 0, durS: cut.totalS, status: "ok" as const, ref: "bed", owner: "score" as const, src: "/api/sound/takes/st_gone/file" };
    const doc = compileCut({ ...cut, clips: [...cut.clips, bed] }, {}, { bed: "st_gone" });
    const r = await runCutExport({ document: doc, projectId: "p-tool" });
    const row = r.unreachable.find((u) => u.takeId === "st_gone");
    expect(row?.why).toBe("take gone from the store");
    expect(row?.detail).toEqual(expect.any(String));
    expect(row?.detail).not.toBe("");
  });
});
