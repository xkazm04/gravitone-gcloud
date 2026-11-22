// LANE: A REASONING TURN DOES NOT START IN THE REPO.
//
// `runClaude` used to spawn `claude` with no cwd, so every frames / research /
// recalibrate turn started in the server's working directory - the repo root - and
// the CLI loaded that tree's CLAUDE.md (+ @imports), .claude/rules and settings as
// ambient context ahead of the creator's material. Measured on one trivial prompt
// (claude 2.1.330): 43,463 input tokens from the repo root against 23,650 from a
// neutral directory with --safe-mode.
//
// The cwd is measured where it matters, in the child: a stand-in `claude` first on
// PATH records process.cwd() and argv, the same way tests/_engine/fake-claude.mjs
// records argv (which does not log cwd). The stand-in is private to this file.
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { neutralCwd, runClaude, USES_SHELL } from "@/lib/claudeCli";

import { keepEnv } from "./_helpers";

keepEnv(["PATH", "LOTB_CWD_LOG"]);

const ENVELOPE = JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "ok", session_id: "s", total_cost_usd: 0, duration_ms: 1 });

let dir: string | null = null;
test.afterAll(() => {
  // The one directory this file made, and the stand-in's two files: named, not swept.
  if (dir === null) return;
  for (const f of ["engine.mjs", "claude.cmd", "claude", "log.jsonl"]) rmSync(path.join(dir, f), { force: true });
  rmdirSync(dir);
  dir = null;
});

const isUnder = (child: string, parent: string): boolean => {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

test("the reasoning spawn runs in a neutral cwd, outside the repo, with its sandbox argv intact", async () => {
  dir = mkdtempSync(path.join(tmpdir(), "gravitone-cwdprobe-"));
  const log = path.join(dir, "log.jsonl");
  const engine = path.join(dir, "engine.mjs");
  writeFileSync(
    engine,
    `import { appendFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(log)}, JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2), anthropicKey: "ANTHROPIC_API_KEY" in process.env }) + "\\n");\nprocess.stdin.resume();\nprocess.stdin.on("end", () => console.log(${JSON.stringify(ENVELOPE)}));\n`,
  );
  if (USES_SHELL) writeFileSync(path.join(dir, "claude.cmd"), ["@echo off", `"${process.execPath}" "${engine}" %*`, "exit /b %ERRORLEVEL%", ""].join("\r\n"));
  else {
    writeFileSync(path.join(dir, "claude"), `#!/bin/sh\nexec "${process.execPath}" "${engine}" "$@"\n`);
    chmodSync(path.join(dir, "claude"), 0o755);
  }
  const savedKey = process.env.ANTHROPIC_API_KEY;
  process.env.PATH = `${dir}${path.delimiter}${process.env.PATH ?? ""}`;
  process.env.ANTHROPIC_API_KEY = "sk-probe-must-be-stripped";
  try {
    const r = await runClaude("# CWD ok\n");
    expect(r.text).toBe("ok");
  } finally {
    if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = savedKey;
  }
  expect(existsSync(log), "the stand-in was not reached").toBe(true);
  const seen = JSON.parse(readFileSync(log, "utf8").trim().split("\n").at(-1)!) as { cwd: string; argv: string[]; anthropicKey: boolean };

  // cwd: set, the one neutralCwd() names, not the repo or any ancestor of it.
  const repo = process.cwd();
  expect(path.resolve(seen.cwd)).toBe(path.resolve(neutralCwd()));
  expect(isUnder(path.resolve(seen.cwd), path.resolve(tmpdir()))).toBe(true);
  expect(isUnder(repo, path.resolve(seen.cwd)), "the cwd is the repo or one of its ancestors").toBe(false);
  expect(isUnder(path.resolve(seen.cwd), repo), "the cwd is inside the repo").toBe(false);
  // No ancestor of it holds a CLAUDE.md the CLI would walk up into.
  for (let d = path.resolve(seen.cwd); ; d = path.dirname(d)) {
    expect(existsSync(path.join(d, "CLAUDE.md")), `CLAUDE.md in ${d}`).toBe(false);
    if (path.dirname(d) === d) break;
  }

  // argv and env strip unchanged.
  const at = seen.argv.indexOf("--allowed-tools");
  expect(seen.argv[at + 1], "--allowed-tools swallowed the next flag").toBe("");
  expect(seen.argv[seen.argv.indexOf("--max-turns") + 1]).toBe("1");
  expect(seen.anthropicKey, "ANTHROPIC_API_KEY reached the child").toBe(false);
});

test("the neutral cwd is made once per process", () => {
  expect(neutralCwd()).toBe(neutralCwd());
});
