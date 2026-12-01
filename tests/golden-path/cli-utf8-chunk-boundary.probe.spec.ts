// LANE — A CHARACTER SPLIT ACROSS TWO PIPE CHUNKS ARRIVES WHOLE (dynamic).
//
// WHAT WAS WRONG. lib/claudeCli.ts's spawnTurn collected stdout as
// `out += chunk`, which decodes every Buffer on its own. A multi-byte UTF-8
// character whose bytes fell on both sides of a pipe boundary therefore came
// back as two U+FFFD replacement characters — inside the engine's answer, which
// is then parsed and kept. The agent seam's twin (lib/agent/spawnTurn.ts) has
// always concatenated Buffers and decoded once; the reasoning door had not.
//
// WHAT THIS PROBE DRIVES. The REAL `spawnTurn`, through its real shell setting,
// against a stand-in `claude` first on PATH that writes one JSON envelope in
// two writes with a pause between them, the split landing inside an em dash
// (E2 | 80 94). The pause makes the two writes two `data` events.
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { test, expect } from "@playwright/test";

import { USES_SHELL, spawnTurn } from "@/lib/claudeCli";

import { keepEnv } from "./_helpers";

keepEnv(["PATH", "Path"]);

const ANSWER = "a beat — a cut — a claim";

/** The stand-in: drain stdin, then write the envelope split inside the first
 *  em dash's bytes, 300 ms apart. */
const STUB = `
const env = Buffer.from(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: ${JSON.stringify(ANSWER)} }), "utf8");
const dash = env.indexOf(Buffer.from("\\u2014", "utf8"));
process.stdin.resume();
process.stdin.on("end", () => {
  process.stdout.write(env.subarray(0, dash + 1));
  setTimeout(() => process.stdout.write(env.subarray(dash + 1)), 300);
});
`;

test("stdout: a multi-byte character split across two chunks is decoded whole", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "gravitone-utf8-"));
  const script = path.join(dir, "stub.cjs");
  writeFileSync(script, STUB);
  if (USES_SHELL) {
    writeFileSync(path.join(dir, "claude.cmd"), ["@echo off", `"${process.execPath}" "${script}" %*`, "exit /b %ERRORLEVEL%", ""].join("\r\n"));
  } else {
    const sh = path.join(dir, "claude");
    writeFileSync(sh, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
    chmodSync(sh, 0o755);
  }
  const saved = { PATH: process.env.PATH, Path: process.env.Path };
  try {
    process.env.PATH = `${dir}${path.delimiter}${saved.PATH ?? saved.Path ?? ""}`;
    if (saved.Path !== undefined) process.env.Path = process.env.PATH;
    const text = await spawnTurn("prompt", ["-p"], { timeoutMs: 60_000, cwd: dir }, (out) => String((JSON.parse(out) as { result: string }).result));
    console.log(`[cli] split em dash -> ${JSON.stringify(text)}`);
    expect(text.includes("�"), "a replacement character reached the answer").toBe(false);
    expect(text).toBe(ANSWER);
  } finally {
    if (saved.PATH === undefined) delete process.env.PATH;
    else process.env.PATH = saved.PATH;
    if (saved.Path === undefined) delete process.env.Path;
    else process.env.Path = saved.Path;
    rmSync(dir, { recursive: true, force: true });
  }
});
