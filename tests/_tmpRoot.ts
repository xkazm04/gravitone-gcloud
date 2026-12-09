// VITEST GLOBAL SETUP: one temp root per run, removed at the end.
// Every mkdtemp under os.tmpdir() (and every child process's tempfile.mkdtemp) lands inside it
// because TEMP/TMP/TMPDIR are repointed before any worker starts, so a test that forgets to clean
// up can leak at most this one directory, and this teardown removes it.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let root: string | undefined;

export function setup(): void {
  root = mkdtempSync(path.join(tmpdir(), "gt-vitest-run-"));
  process.env["TEMP"] = root;
  process.env["TMP"] = root;
  process.env["TMPDIR"] = root;
}

export function teardown(): void {
  if (root !== undefined) rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
