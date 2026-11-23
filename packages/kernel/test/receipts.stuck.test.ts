import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { eventsMigrations } from "../src/events.ts";
import { claimReceipt, interruptPending, interruptStale, RECEIPT_STALE_PENDING_MS, receiptsMigrations, releaseInterrupted, stuckReceipts, type ReceiptKey } from "../src/pricing/receipts.ts";
import { migrate } from "../src/migrate.ts";
import { openStore, type Store } from "../src/store.ts";
import { must, scratch } from "./helpers.ts";

// A claim a crash left pending blocks its key for good: "in flight since" on every press. The
// road back is the operator's: interrupt (the server is stopped), list, release - and the key
// spends again. Driven through the CLI over a temp store, and never the operator's.

const tmp = scratch("receipts-stuck");
afterAll(() => tmp.dispose());
const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, "..", "..", "..", "pipeline", "kernel.mts");
const ACTOR = { kind: "machine", id: "box.render" } as const;
const K: ReceiptKey = { scope: "suno-listen", key: "take-1", mode: "live" };
const V = z.object({ n: z.number() });
let n = 0;

function crashed(): { file: string; open(): Store } {
  const file = path.join(tmp.dir, `r-${++n}.sqlite`);
  const open = (): Store => must(openStore(file));
  const s = open();
  must(migrate(s, [eventsMigrations, receiptsMigrations], { snapshotDir: tmp.dir }));
  must(s.tx((t) => claimReceipt(t, K, "h", V, ACTOR)));
  s.close();
  return { file, open };
}

const run = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env: { ...process.env, GRAVITONE_STORE_PATH: path.join(tmp.dir, "never-opened.sqlite") }, timeout: 60_000 });

describe("a crashed claim", () => {
  it("reads in flight until it is interrupted, then interrupted - and release lets the key spend", () => {
    const { file, open } = crashed();
    let s = open();
    const flight = s.tx((t) => claimReceipt(t, K, "h", V, ACTOR));
    expect(!flight.ok && flight.error.message).toMatch(/in flight since/);
    must(s.tx((t) => interruptPending(t, ACTOR, "suno-listen")));
    const held = s.tx((t) => claimReceipt(t, K, "h", V, ACTOR));
    expect(!held.ok && held.error).toMatchObject({ code: "refused", message: expect.stringMatching(/interrupted mid-call/) });
    s.close();

    const listed = run("receipts", "list", "--store", file);
    expect(listed.status, listed.stderr).toBe(0);
    expect(listed.stdout).toMatch(/interrupted\s+live\s+suno-listen\/take-1\s+claimed \d{4}-/);

    const freed = run("receipts", "release", "suno-listen", "take-1", "--store", file);
    expect(freed.status, freed.stderr).toBe(0);
    s = open();
    expect(must(s.tx((t) => claimReceipt(t, K, "h", V, ACTOR)))).toEqual({ kind: "fresh" });
    const rel = must(s.read((r) => r.get("SELECT actor_kind, actor_id FROM events WHERE type = 'receipt.released'")));
    expect(rel).toMatchObject({ actor_kind: "operator", actor_id: "operator" });
    s.close();
  });

  it("is interrupted by the CLI only when the operator says the server is stopped", () => {
    const { file, open } = crashed();
    const refused = run("receipts", "interrupt", "suno-listen", "--store", file);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain("--server-stopped");
    const done = run("receipts", "interrupt", "suno-listen", "--store", file, "--server-stopped");
    expect(done.status, done.stderr).toBe(0);
    const s = open();
    expect(must(s.read((r) => stuckReceipts(r))).map((x) => x.state)).toEqual(["interrupted"]);
    s.close();
  });

  it("is not released while pending, and a release names what it cannot find", () => {
    const { file, open } = crashed();
    const s = open();
    const pending = s.tx((t) => releaseInterrupted(t, K.scope, K.key, ACTOR));
    expect(!pending.ok && pending.error).toMatchObject({ code: "refused" });
    const missing = s.tx((t) => releaseInterrupted(t, K.scope, "nope", ACTOR));
    expect(!missing.ok && missing.error.code).toBe("not-found");
    s.close();
    expect(run("receipts", "release", "suno-listen", "take-1", "--store", file).status).toBe(2);
  });

  it("refuses every receipts verb without --store, naming the operator's path", () => {
    const r = run("receipts", "list");
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("never-opened.sqlite");
  });
});

describe("the stale sweep", () => {
  const clock = { ms: Date.parse("2026-11-22T10:00:00.000Z") };
  const at = (): Store => must(openStore(path.join(tmp.dir, `stale-${++n}.sqlite`), { clock: () => new Date(clock.ms) }));
  const events = (s: Store) => must(s.read((r) => r.all("SELECT type FROM events WHERE type = 'receipt.interrupted'"))).length;

  it("leaves a claim under the bound in flight, and names one past it interrupted durably", () => {
    const s = at();
    must(migrate(s, [eventsMigrations, receiptsMigrations], { snapshotDir: tmp.dir }));
    must(s.tx((t) => claimReceipt(t, K, "h", V, ACTOR)));

    clock.ms += RECEIPT_STALE_PENDING_MS - 1;
    expect(must(s.tx((t) => interruptStale(t, ACTOR, K.scope)))).toEqual([]);
    const flight = s.tx((t) => claimReceipt(t, K, "h", V, ACTOR));
    expect(!flight.ok && flight.error.message).toMatch(/in flight since/);

    clock.ms += 2;
    expect(must(s.tx((t) => interruptStale(t, ACTOR, K.scope)))).toEqual([K]);
    const refused = s.tx((t) => claimReceipt(t, K, "h", V, ACTOR));
    expect(!refused.ok && refused.error).toMatchObject({ code: "refused", message: expect.stringMatching(/interrupted mid-call.*claimed 30 min ago/) });
    // The refusal threw, and the naming it follows still stands in a second read.
    expect(must(s.read((r) => stuckReceipts(r))).map((x) => x.state)).toEqual(["interrupted"]);
    expect(events(s)).toBe(1);
    must(s.tx((t) => interruptStale(t, ACTOR, K.scope)));
    expect(events(s)).toBe(1);
    s.close();
  });
});
