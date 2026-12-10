import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { sessionPath, writeSession } from "../../lib/publish/sessions.ts";

// A resumable upload's session write rides out a file Windows holds for a moment, and leaves no
// .tmp behind when it never lands. The rename is injected; no network, no real contention.

const dir = mkdtempSync(path.join(tmpdir(), "gt-publish-session-write-"));
const SHA = "a".repeat(64);
let saved: string | undefined;
beforeAll(() => {
  saved = process.env["PUBLISH_STORE_DIR"];
  process.env["PUBLISH_STORE_DIR"] = dir;
});
afterAll(() => {
  if (saved === undefined) delete process.env["PUBLISH_STORE_DIR"];
  else process.env["PUBLISH_STORE_DIR"] = saved;
  rmSync(dir, { recursive: true, force: true });
});

const busy = (): NodeJS.ErrnoException => Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
const strays = (): string[] => readdirSync(path.join(dir, "sessions")).filter((f) => f.endsWith(".tmp"));

describe("writeSession", () => {
  it("a rename refused twice then allowed lands the session", async () => {
    let calls = 0;
    await writeSession("slot_a", "https://www.googleapis.com/upload/session/1", SHA, async (from, to) => {
      if (++calls <= 2) throw busy();
      await rename(from, to);
    });
    expect(calls).toBe(3);
    const file = sessionPath("slot_a");
    expect(file.ok && JSON.parse(readFileSync(file.value, "utf8"))).toEqual({ sessionUri: "https://www.googleapis.com/upload/session/1", sha256: SHA });
    expect(strays()).toEqual([]);
  });

  it("a rename that is always refused removes its tmp and surfaces the error", async () => {
    await expect(
      writeSession("slot_b", "https://www.googleapis.com/upload/session/2", SHA, async () => {
        throw busy();
      }),
    ).rejects.toThrow(/EBUSY/);
    expect(strays()).toEqual([]);
    const file = sessionPath("slot_b");
    expect(file.ok && readdirSync(path.dirname(file.value)).includes("slot_b.json")).toBe(false);
  });
});
