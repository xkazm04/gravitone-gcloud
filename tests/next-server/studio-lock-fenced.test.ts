// THE STUDIO LOCK IS FENCED (W2-B): a holder whose lock was broken stops before its next action and
// never touches the new holder's file. The driver runs on a fake browser; nothing is opened or spent.

import { mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync, readdirSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const calls: string[] = [];
let onGoto: () => Promise<void> = async () => undefined;

vi.mock("../../lib/imaging/studio/browser.ts", () => {
  const page = {
    route: async () => void calls.push("route"),
    on: () => void calls.push("on"),
    off: () => undefined,
    unroute: async () => undefined,
    close: async () => undefined,
    goto: async () => {
      calls.push("goto");
      await onGoto();
    },
    url: () => "https://app.leonardo.ai/image-generation",
    locator: () => {
      calls.push("locator");
      throw new Error("a locator was used after the lock was lost");
    },
  };
  return {
    attach: async () => {
      calls.push("attach");
      return {};
    },
    profileContext: () => ({ newPage: async () => (calls.push("newPage"), page) }),
    isSignedIn: async () => true,
    studioEndpoint: () => "http://127.0.0.1:1",
  };
});

import { studioGenerate } from "../../lib/imaging/studio/driver.ts";
import { throwIfStudioLockLost, withStudioLock } from "../../lib/imaging/studio/lock.ts";
import { StudioError } from "../../lib/imaging/studio/types.ts";

const made: string[] = [];
const lockFile = () => {
  const d = mkdtempSync(path.join(tmpdir(), "gt-studiolock-"));
  made.push(d);
  return path.join(d, "leonardo-studio.lock");
};
afterEach(() => {
  calls.length = 0;
  onGoto = async () => undefined;
  for (const d of made.splice(0)) {
    for (const f of readdirSync(d)) unlinkSync(path.join(d, f));
    rmdirSync(d);
  }
});

const timing = { staleMs: 5 * 60_000, waitMs: 500 };
const steal = (f: string) => writeFileSync(f, JSON.stringify({ pid: 1, at: "x", nonce: "the-new-holder", by: "other" }));
const until = async (p: () => boolean) => {
  for (let i = 0; i < 500 && !p(); i++) await new Promise((r) => setTimeout(r, 10));
};

describe("the studio lock is fenced", () => {
  it("a lost lock aborts the holder's signal and its renewal never touches the new holder's file", async () => {
    const f = lockFile();
    let signal: AbortSignal | undefined;
    const old = new Date(Date.now() - 4 * 60_000);
    await withStudioLock(
      async (s) => {
        signal = s;
        steal(f);
        utimesSync(f, old, old);
        await until(() => s.aborted);
      },
      { file: f, timing, touchMs: 15 },
    );
    expect(signal?.aborted).toBe(true);
    expect(() => throwIfStudioLockLost(signal)).toThrow(StudioError);
    expect(statSync(f).mtimeMs).toBeCloseTo(old.getTime(), -3);
    expect(JSON.parse(readFileSync(f, "utf8")).nonce).toBe("the-new-holder");
  });

  it("a driver whose lock is already lost performs no action at all", async () => {
    const f = lockFile();
    const run = withStudioLock(
      async (s) => {
        steal(f);
        await until(() => s.aborted);
        return studioGenerate("a still", "16:9");
      },
      { file: f, timing, touchMs: 15 },
    );
    await expect(run).rejects.toThrow(/lock was lost/);
    expect(calls).toEqual([]);
  });

  it("a driver that loses the lock mid-flight stops before its next action", async () => {
    const f = lockFile();
    let held: AbortSignal | undefined;
    onGoto = async () => {
      steal(f);
      await until(() => held?.aborted === true);
    };
    const run = withStudioLock((s) => ((held = s), studioGenerate("a still", "16:9")), { file: f, timing, touchMs: 15 });
    await expect(run).rejects.toThrow(/lock was lost/);
    expect(calls).toEqual(["attach", "newPage", "route", "on", "goto"]);
    expect(JSON.parse(readFileSync(f, "utf8")).nonce).toBe("the-new-holder");
  });
});
