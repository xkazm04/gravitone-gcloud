import { mkdirSync, writeFileSync } from "node:fs";
import { rename } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { blobStore } from "../src/blob.ts";
import { scratch } from "./helpers.ts";

// A HELD DESTINATION IS NAMED, NOT SHRUGGED AT (kernel-store-and-events/concurrency-guards). On
// Windows an indexer, a reader or an antivirus scan holds a path open and the rename onto it fails
// with EPERM for as long as it holds it. When the bounded retry runs out, the failure says which
// file, how many tries and how long - not "cannot write <sha>" over a bare platform code.

const tmp = scratch("blob-exhaustion");
afterAll(() => tmp.dispose());
let n = 0;
const root = () => path.join(tmp.dir, `root-${++n}`);
const bytes = (s: string) => new TextEncoder().encode(s);
const held = (code: string) => () => Promise.reject(Object.assign(new Error(`${code}: operation not permitted`), { code }));

describe("a rename that stays held", () => {
  it("fails naming the destination, the tries made and the time they took", async () => {
    let calls = 0;
    const b = blobStore(root(), { renameTries: 3, rename: () => (calls++, held("EPERM")()) });
    const r = await b.put(bytes("held"), "text/plain");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(calls).toBe(3);
    expect(r.error.code).toBe("unavailable");
    const sha = createHash("sha256").update("held").digest("hex");
    expect(r.error.message).toContain(`${sha.slice(0, 2)}${path.sep}${sha.slice(2)}`);
    expect(r.error.message).toMatch(/stayed held through 3 renames over \d+ ms \(last: EPERM\)/);
  });

  it("the default try count is the one the name promises: eleven tries, not ten plus one", async () => {
    let calls = 0;
    const b = blobStore(root(), { rename: () => (calls++, held("EBUSY")()) });
    const r = await b.put(bytes("eleven"), "text/plain");
    expect(r.ok).toBe(false);
    expect(calls).toBe(11);
  }, 20_000);

  it("a failure that is not a hold is reported at once, without retrying", async () => {
    let calls = 0;
    const b = blobStore(root(), { rename: () => (calls++, held("EXDEV")()) });
    const r = await b.put(bytes("cross"), "text/plain");
    expect(r.ok ? "" : r.error.message).not.toContain("stayed held");
    expect(calls).toBe(1);
  });

  it("an address a racing writer filled with the same bytes is a success, not an exhaustion", async () => {
    const dir = root();
    const data = bytes("raced");
    const sha = createHash("sha256").update("raced").digest("hex");
    const b = blobStore(dir, {
      renameTries: 2,
      rename: (from, to) => {
        // The other writer lands first; this rename then meets its held handle.
        mkdirSync(path.dirname(to), { recursive: true });
        writeFileSync(to, data);
        void from;
        return held("EPERM")();
      },
    });
    const r = await b.put(data, "text/plain");
    expect(r.ok && r.value.sha256).toBe(sha);
  });

  it("the real rename still lands the file", async () => {
    const b = blobStore(root(), { rename });
    const r = await b.put(bytes("plain"), "text/plain");
    expect(r.ok).toBe(true);
  });
});
