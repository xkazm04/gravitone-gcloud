// Liveness for pipeline/check-errors.mts, in the shape of next-gates.test.ts beside it: a gate
// that has never been seen to fail is a guess. Each errors--* fixture is a minimal fake repo
// holding exactly ONE seeded violation; the real script runs over it in a child process and its
// exit code and output are the assertion. The clean twin carries the near-misses the gate must
// not flag (isAppError, a rethrown Result error, a `drop:`-marked catch, a handler that logs, a
// test file), so a gate that flags everything fails here too.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";

vi.setConfig({ testTimeout: 30_000 });

const ROOT = path.resolve(import.meta.dirname, "../..");
const SCRIPT = path.join(ROOT, "pipeline", "check-errors.mts");
const FIXTURES = path.join(import.meta.dirname, "fixtures");

function gate(root: string, extra: string[] = []): { code: number | null; out: string } {
  const r = spawnSync(process.execPath, [SCRIPT, "--root", root, ...extra], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
const fixture = (name: string): string => path.join(FIXTURES, name);

const seeded: ReadonlyArray<readonly [fixture: string, where: string, check: string]> = [
  ["errors--instanceof", "lib/a.ts:3", "instanceof-apperror"],
  ["errors--result-as-error", "lib/a.ts:3", "result-as-bare-error"],
  ["errors--bare-error-core", "packages/kernel/src/a.ts:2", "bare-error-in-core"],
  ["errors--catch-comment-only", "lib/a.ts:6", "swallowed-catch"],
  ["errors--catch-console", "lib/a.ts:6", "swallowed-catch"],
  ["errors--promise-catch-silent", "lib/a.ts:5", "swallowed-catch"],
];

describe("seeded violations are refused", () => {
  test.each(seeded)("%s -> exit 1 naming %s", (name, where, check) => {
    const { code, out } = gate(fixture(name));
    expect(code).toBe(1);
    expect(out).toContain(`${where}  ${check}`);
  });
});

describe("the swallowed-catch baseline only shrinks", () => {
  test("one site more than the baseline holds is refused", () => {
    const { code, out } = gate(fixture("errors--baseline-grew"));
    expect(code).toBe(1);
    expect(out).toContain("2 site(s), the baseline holds 1");
  });
  test("one site fewer is refused until the file delists itself", () => {
    const { code, out } = gate(fixture("errors--baseline-stale"));
    expect(code).toBe(1);
    expect(out).toContain("--shrink");
  });
  test("--shrink lowers an entry and never raises one", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-errors-"));
    try {
      const write = (name: string): void => {
        fs.cpSync(fixture(name), dir, { recursive: true });
      };
      const baseline = (): unknown => JSON.parse(fs.readFileSync(path.join(dir, "pipeline", "errors-baseline.json"), "utf8"));
      write("errors--baseline-stale");
      expect(gate(dir, ["--shrink"]).code).toBe(0);
      expect(baseline()).toEqual({ swallowed: { "lib/a.ts": 1 } });
      write("errors--baseline-grew");
      expect(gate(dir, ["--shrink"]).code).toBe(1);
      expect(baseline()).toEqual({ swallowed: { "lib/a.ts": 1 } });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the clean twin passes", () => {
  test("errors--clean -> exit 0", () => {
    const { code, out } = gate(fixture("errors--clean"));
    expect(out).toContain("errors: clean");
    expect(code).toBe(0);
  });
});

describe("a run that could not look is could-not-run, never green", () => {
  test("no source under the walked roots is exit 2", () => {
    expect(gate(fixture("errors--no-source")).code).toBe(2);
  });
  test("a baseline that does not parse is exit 2", () => {
    expect(gate(fixture("errors--baseline-unreadable")).code).toBe(2);
  });
  test("an unknown flag is exit 2", () => {
    expect(gate(fixture("errors--clean"), ["--nope"]).code).toBe(2);
  });
});

describe("the real tree", () => {
  test("is clean against its own baseline", () => {
    const { code, out } = gate(ROOT);
    expect(out).toContain("errors: clean");
    expect(code).toBe(0);
  });
});
