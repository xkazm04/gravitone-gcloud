import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJsonAt } from "@gt/domain/door";
import type { EventInput } from "@gt/domain/event";
import { append, eventsMigrations } from "../src/events.ts";
import { migrate } from "../src/migrate.ts";
import { openStore } from "../src/store.ts";
import { openReadOnly, storageReport, verifyLedger } from "../src/storage.ts";
import { must, scratch } from "./helpers.ts";

// The storage report over a temp store seeded with events, and the CLI's two doors over it: the
// read-only open (a write on it is refused by the engine), and the refusal to guess a store.

const tmp = scratch("storage");
afterAll(() => tmp.dispose());
const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, "..", "..", "..", "pipeline", "kernel.mts");

const ev = (i: number, type: string): EventInput => ({ actor: { kind: "machine", id: "box.render" }, type, subject: { kind: "job", id: `j${i}` }, data: { i } });

function seeded(name: string, counts: Record<string, number>): string {
  const file = path.join(tmp.dir, name);
  const s = must(openStore(file));
  must(migrate(s, [eventsMigrations], { snapshotDir: tmp.dir }));
  let i = 0;
  for (const [type, n] of Object.entries(counts)) for (let k = 0; k < n; k++) must(s.tx((t) => append(t, ev(++i, type))));
  s.close();
  return file;
}

const run = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env: { ...process.env, GRAVITONE_STORE_PATH: path.join(tmp.dir, "never-opened.sqlite") }, timeout: 60_000 });

describe("storageReport", () => {
  it("counts rows, sizes tables with a basis, and ranks event types", () => {
    const file = seeded("a.sqlite", { "job.done": 5, "job.failed": 2, "job.claimed": 3 });
    const ro = must(openReadOnly(file));
    try {
      const r = must(storageReport(ro.reader));
      const events = r.tables.find((t) => t.table === "events");
      expect(events?.rows).toBe(10);
      expect(events?.rowsBasis).toBe("count");
      expect(["dbstat", "estimate"]).toContain(events?.bytesBasis);
      expect(events?.bytes).toBeGreaterThan(0);
      expect(r.tables.reduce((a, t) => a + t.share, 0)).toBeCloseTo(1, 5);
      expect(r.topEventTypes.map((t) => [t.type, t.count])).toEqual([["job.done", 5], ["job.claimed", 3], ["job.failed", 2]]);
      expect(r.freeShare).toBeGreaterThanOrEqual(0);
      expect(r.freeBasis).toBe("pragma");
      expect(r.fileBytes).toBe(r.pageSize * r.pageCount);
    } finally {
      ro.close();
    }
  });

  it("is read-only: the engine refuses a write through the door's own handle", () => {
    const file = seeded("b.sqlite", { "job.done": 1 });
    const ro = must(openReadOnly(file));
    try {
      expect(() => ro.reader.all("CREATE TABLE x (a)")).toThrow();
    } finally {
      ro.close();
    }
    // The write did not land by another route either.
    const check = new DatabaseSync(file, { readOnly: true });
    expect(check.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'x'").get()?.["n"]).toBe(0);
    check.close();
  });

  it("a missing file is refused, never created", () => {
    const r = openReadOnly(path.join(tmp.dir, "absent.sqlite"));
    expect(r.ok).toBe(false);
  });
});

describe("kernel.mts storage and verify", () => {
  it("prints the report for --store", () => {
    const file = seeded("c.sqlite", { "job.done": 2 });
    const r = run("storage", "--store", file, "--json");
    expect(r.status, r.stderr).toBe(0);
    const doc = must(parseJsonAt("storage report", z.object({ topEventTypes: z.array(z.object({ type: z.string(), count: z.number() })) }), r.stdout));
    expect(doc.topEventTypes[0]).toEqual({ type: "job.done", count: 2 });
  });

  it("refuses without --store, naming the operator's path, and does not create it", () => {
    for (const verb of ["storage", "verify"]) {
      const r = run(verb);
      expect(r.status).toBe(2);
      expect(r.stderr).toContain("never-opened.sqlite");
      expect(r.stderr).toContain("--yes-operator-store");
    }
    expect(run("storage", "--yes-operator-store").stderr).toContain("no store at");
  });

  it("verify says ok, then names the first broken seq", () => {
    const file = seeded("d.sqlite", { "job.done": 4 });
    const ok = run("verify", "--store", file);
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.stdout).toContain("ok: 4 events");
    const raw = new DatabaseSync(file);
    raw.exec("DROP TRIGGER events_no_update; UPDATE events SET data = '{\"i\":99}' WHERE seq = 3");
    raw.close();
    const bad = run("verify", "--store", file);
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain("broken at seq 3");
    const ro = must(openReadOnly(file));
    expect(must(verifyLedger(ro.reader)).state).toBe("tampered");
    ro.close();
  });
});
