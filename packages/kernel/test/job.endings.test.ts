import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJsonAt } from "@gt/domain/door";
import { JOB_ENDING_EVENTS, SETTLED_ENDING_EVENTS, endsJob } from "@gt/domain/job.endings";
import { findPython, must, scratch } from "./helpers.ts";

// One list of job endings. The Python settler keeps a copy in its own language (it cannot import a
// TypeScript module), so this test is the seam: it parses job_settle.py and fails the moment the
// two lists disagree. The second case drives the sweep over a job Node money-stopped.

const here = path.dirname(fileURLToPath(import.meta.url));
const py = path.join(here, "..", "py", "job_settle.py");

function pythonEndingEvents(): string[] {
  const m = /^ENDING_EVENTS = \(([^)]*)\)/m.exec(readFileSync(py, "utf8"));
  if (m === null) throw new Error("job_settle.py has no ENDING_EVENTS tuple");
  return [...(m[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1] ?? "");
}

describe("the job endings", () => {
  it("names a money stop, which the state machine does not", () => {
    expect(JOB_ENDING_EVENTS).toContain("job.stopped");
    expect(endsJob("job.stopped")).toBe(true);
    expect(endsJob("job.yielded")).toBe(false);
  });

  it("is the list job_settle.py keeps", () => {
    expect([...pythonEndingEvents()].sort()).toEqual([...SETTLED_ENDING_EVENTS].sort());
  });
});

const python = findPython();

describe.skipIf(python === undefined)("python settles a money-stopped job", () => {
  it("is owed a settle, told it stopped, once, with state still failed", () => {
    const s = scratch("settle-stopped");
    try {
      const store = path.join(s.dir, "store.sqlite");
      const r = spawnSync(python!, [path.join(here, "settle_stopped.py"), store], { encoding: "utf8", env: { ...process.env, GRAVITONE_STORE_PATH: store }, timeout: 60_000 });
      expect(r.status, r.stderr).toBe(0);
      const got = must(
        parseJsonAt("settle report", z.object({ told: z.array(z.string()), swept: z.array(z.string()), again: z.array(z.string()), state: z.string(), events: z.array(z.string()) }), r.stdout.trim().split("\n").pop() ?? ""),
      );
      expect(got.told).toEqual(["stopped"]);
      expect(got.swept).toEqual(["job:forge:stopped"]);
      expect(got.again).toEqual([]);
      expect(got.state).toBe("failed");
      expect(got.events).toEqual(["job.stopped", "job.settled"]);
    } finally {
      s.dispose();
    }
  }, 90_000);
});
