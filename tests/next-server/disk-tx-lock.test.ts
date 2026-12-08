// THE DISK LOCK'S OWNERSHIP (W2-B): a lock is released only by the holder whose nonce it still
// carries, and a stale lock is broken by one contender's rename, never by two plain deletes.

import { mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync, existsSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { acquireLock, acquireLockHandle } from "../../lib/diskTx.ts";

const made: string[] = [];
function lockPath(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-disktx-"));
  made.push(dir);
  return path.join(dir, "x.lock");
}
afterEach(() => {
  for (const d of made.splice(0)) {
    for (const f of readdirSync(d)) unlinkSync(path.join(d, f));
    rmdirSync(d);
  }
});

const age = (f: string, ms: number) => {
  const t = new Date(Date.now() - ms);
  utimesSync(f, t, t);
};

describe("disk lock ownership", () => {
  it("writes a nonce beside pid and time", async () => {
    const f = lockPath();
    const h = await acquireLockHandle(f, { by: "t" });
    const body = JSON.parse(readFileSync(f, "utf8"));
    expect(body.nonce).toBe(h.nonce);
    expect(body.pid).toBe(process.pid);
    expect(body.by).toBe("t");
    await h.release();
    expect(existsSync(f)).toBe(false);
  });

  it("a holder whose lock was broken cannot delete the new holder's lock", async () => {
    const f = lockPath();
    const old = await acquireLockHandle(f);
    age(f, 60_000);
    const next = await acquireLockHandle(f, { timing: { staleMs: 1_000, waitMs: 1_000 } });
    expect(await old.holds()).toBe(false);
    await old.release();
    expect(existsSync(f)).toBe(true);
    expect(await next.holds()).toBe(true);
    await next.release();
    expect(existsSync(f)).toBe(false);
  });

  it("two contenders over a stale lock: one wins, the other waits for it", async () => {
    const f = lockPath();
    writeFileSync(f, JSON.stringify({ pid: 1, at: "x", nonce: "dead" }));
    age(f, 60_000);
    const timing = { staleMs: 1_000, waitMs: 400 };
    const results = await Promise.allSettled([acquireLockHandle(f, { timing }), acquireLockHandle(f, { timing })]);
    const won = results.filter((r) => r.status === "fulfilled");
    expect(won).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    const winner = (won[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof acquireLockHandle>>>).value;
    expect(await winner.holds()).toBe(true);
    await winner.release();
    expect(readdirSync(path.dirname(f))).toEqual([]);
  });

  it("acquireLock still resolves to a release function", async () => {
    const f = lockPath();
    const release = await acquireLock(f);
    expect(existsSync(f)).toBe(true);
    await release();
    expect(existsSync(f)).toBe(false);
  });
});
