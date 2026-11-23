// LANE — THE TEXT ENGINE'S LOG LINE (dynamic).
//
// The imaging and music engines each have one of these; the text engine did not,
// which is how its scrubber came to hold a credential list two entries shorter
// than the one the spawn door strips.
//
// WHAT THE LINE IS FOR. lib/text/log.ts prints one line per reasoning turn — the
// only standing record of which engine served, at what rung, after which descent,
// and for how much. It is also the surface most likely to leak, because it is the
// one place a vendor's own error text is spliced into something we print.
//
// The second test is source-coupled and says why: the scrubber's list of
// credential-shaped environment variables must match lib/claudeCli.ts's
// METERED_AUTH_VARS, and no reference search can express that — the constant is
// module-private in the transport and duplicated here deliberately, because the
// log importing the spawn door would be the wrong dependency direction. Same
// shape and same reasoning as harness-gate.probe.spec.ts.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { test, expect } from "@playwright/test";

import { formatTurn, promptDigest, scrub } from "@/lib/text/log";
import { __resetTurnStats, recordTurn, turnStats } from "@/lib/text/stats";

import { keepEnv, stripComments } from "./_helpers";

const GOOGLE_KEY = "AIzaSyFAKEfakeFAKEfake0123456789abcd";
const ANTHROPIC_KEY = "sk-ant-api03-FAKEfakeFAKEfake0123456789";

keepEnv([
  "GOOGLE_AI_API_KEY",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_CUSTOM_HEADERS",
]);

const base = { turn: "edit-plan" as const, env: "local", ms: 4200, promptChars: 1180 };

/* ── the line ─────────────────────────────────────────────────────────────── */

test("log: a served turn names the engine, the rung and the cost basis", () => {
  const line = formatTurn({ ...base, provider: "claude-cli", model: "claude-opus-5", rung: "preferred" });
  console.log(`[text-log] ok -> ${line}`);
  expect(line).toContain("provider=claude-cli");
  expect(line).toContain("rung=preferred");
  // An unpriced turn is UNPRICED, not free. A missing number must never print
  // as a zero — that is the difference between "we do not know" and "it cost
  // nothing", and only one of them is true.
  expect(line).toContain("cost=unpriced");
  expect(line).not.toContain("cost=$0.0000");
});

test("log: a DESCENT is on the line, with the reason each candidate dropped out", () => {
  const line = formatTurn({
    ...base,
    provider: "google",
    model: "gemini-3.1-pro-preview",
    rung: "alternate",
    tried: [{ provider: "claude-cli", why: "not-logged-in" }],
  });
  console.log(`[text-log] descent -> ${line}`);
  // On a success the trail IS the descent — someone was tried and lost — so it
  // reads `rerouted`, not `tried`. A fleet quietly living on rung 2 is
  // diagnosable from this word alone.
  expect(line).toContain("rerouted=claude-cli:not-logged-in");
  expect(line).toContain("rung=alternate");
});

test("log: a failed turn prints its kind and never a cost", () => {
  const line = formatTurn({ ...base, kind: "no-key", provider: "google", message: "No API key for google." });
  console.log(`[text-log] err -> ${line}`);
  expect(line).toContain("kind=no-key");
  expect(line).not.toContain("cost=");
});

/* ── the scrubber ─────────────────────────────────────────────────────────── */

test("log: the three example lines in lib/text/log.ts's header are what formatTurn prints", () => {
  const header = readFileSync(resolve("lib/text/log.ts"), "utf8")
    .split(/\r?\n/)
    .map((l) => /^\/\/\s+(\[text\] .*)$/.exec(l)?.[1])
    .filter((l): l is string => Boolean(l));
  expect(header, "the header's examples were not found").toHaveLength(3);
  const printed = [
    formatTurn({ turn: "edit-plan", env: "local", ms: 184320, promptChars: 40384, promptSha: "3f9a1c07be52", provider: "claude-cli", model: "claude-opus-5", rung: "preferred", costUsd: 0.8412, schema: "prompted" }),
    formatTurn({
      turn: "scene-direction", env: "local", ms: 41100, promptChars: 31207, promptSha: "c81d5e20a4f7", provider: "google", model: "gemini-3.6-flash", rung: "alternate",
      schema: "native", tried: [{ provider: "claude-cli", why: "managed-platform" }],
    }),
    formatTurn({
      turn: "edit-plan", env: "local", ms: 8, promptChars: 40384, promptSha: "3f9a1c07be52", kind: "not-installed",
      tried: [{ provider: "claude-cli", why: "not-installed" }, { provider: "google", why: "no-key" }],
      message: "No reasoning engine could serve this edit-plan turn.",
    }),
  ];
  expect(header).toEqual(printed);
});

test("digest: ok and err lines alike carry sha=, and only when the turn has one", () => {
  const sha = promptDigest("the notebook");
  expect(sha).toMatch(/^[0-9a-f]{12}$/);
  expect(formatTurn({ ...base, promptSha: sha, provider: "google" })).toContain(` in=1180c sha=${sha} `);
  expect(formatTurn({ ...base, promptSha: sha, kind: "timeout" })).toContain(` in=1180c sha=${sha}`);
  expect(formatTurn({ ...base, provider: "google" })).not.toContain("sha=");
});

test("digest: same bytes, same digest; any change, or a different audio file, is a new one; no content travels", () => {
  const secret = "UNPUBLISHED-CHAPTER-SENTINEL";
  const prompt = `notes: ${secret}`;
  const a = { mimeType: "audio/mp3", bytes: new Uint8Array([1, 2, 3, 4]) };
  const b = { mimeType: "audio/mp3", bytes: new Uint8Array([1, 2, 3, 5]) };
  expect(promptDigest(prompt)).toBe(promptDigest(prompt));
  expect(promptDigest(prompt)).not.toBe(promptDigest(prompt + " "));
  expect(promptDigest(prompt, a)).not.toBe(promptDigest(prompt));
  expect(promptDigest(prompt, a)).not.toBe(promptDigest(prompt, b));
  expect(promptDigest(prompt, a)).toBe(promptDigest(prompt, { ...a, bytes: new Uint8Array(a.bytes) }));
  const line = formatTurn({ ...base, promptSha: promptDigest(prompt, a), provider: "google" });
  console.log(`[text-log] digest -> ${line}`);
  expect(line).not.toContain(secret);
});

test("digest: the recorded turn carries it, and still no prompt", () => {
  __resetTurnStats();
  recordTurn({ ...base, promptSha: "3f9a1c07be52", provider: "google", rung: "alternate" });
  const [r] = turnStats();
  expect(r!.promptSha).toBe("3f9a1c07be52");
  expect(JSON.stringify(turnStats())).not.toContain("promptChars");
  __resetTurnStats();
});

test("scrub: a live key is removed BY VALUE, wherever it appears", () => {
  process.env.GOOGLE_AI_API_KEY = GOOGLE_KEY;
  // By value rather than by field name: a leak is caught even when the vendor
  // splices it into prose we never shaped.
  const out = scrub(`the upstream said: request to ...?key=${GOOGLE_KEY} was rejected`);
  console.log(`[text-log] scrubbed -> ${out}`);
  expect(out).not.toContain(GOOGLE_KEY);
  expect(out).toContain("[redacted]");
});

test("scrub: Bearer tokens, URL credentials and key=value pairs all go", () => {
  expect(scrub("Authorization: Bearer abc.def-123")).not.toContain("abc.def-123");
  expect(scrub("https://user:hunter2@example.com/x")).not.toContain("hunter2");
  expect(scrub('{"api_key":"zzzzzzzzzzzz"}')).not.toContain("zzzzzzzzzzzz");
  // Order matters: Bearer first, or the key/value rule masks the word "Bearer"
  // and leaves the token standing after it.
  expect(scrub("Bearer sk-live-9999999999")).toContain("Bearer [redacted]");
});

test("scrub: every credential the SPAWN DOOR strips is also removed from a log line", () => {
  // The regression this file exists for. ANTHROPIC_CUSTOM_HEADERS is the one
  // that matters: lib/claudeCli.ts strips it from the child precisely because it
  // can carry an authorization header, so a value this process is careful not to
  // hand a subprocess must not be printed either.
  const values: Record<string, string> = {
    ANTHROPIC_API_KEY: ANTHROPIC_KEY,
    ANTHROPIC_AUTH_TOKEN: "at-FAKEfake0123456789abcdef",
    ANTHROPIC_BASE_URL: "https://proxy.internal.example/v1/FAKEtoken0123456789",
    ANTHROPIC_CUSTOM_HEADERS: "X-Api-Key: FAKEheaderVALUE0123456789",
  };
  for (const [name, value] of Object.entries(values)) process.env[name] = value;

  for (const [name, value] of Object.entries(values)) {
    const out = scrub(`the engine reported: ${value} (from ${name})`);
    expect(out, `${name} survived the scrub`).not.toContain(value);
  }
  console.log(`[text-log] ${Object.keys(values).length} spawn-door credentials scrubbed`);
});

test("scrub: the list here matches lib/claudeCli.ts's METERED_AUTH_VARS", () => {
  // Source-coupled because it must be: METERED_AUTH_VARS is module-private in
  // the transport, and the log importing the spawn door would be the wrong
  // dependency direction. So the coupling is checked rather than referenced —
  // the same trade harness-gate.probe.spec.ts makes for a build-time gate.
  const root = resolve(__dirname, "../..");
  const strip = stripComments;
  const listOf = (rel: string, name: string): string[] => {
    const src = strip(readFileSync(resolve(root, rel), "utf8"));
    const m = new RegExp(`${name}\\s*=\\s*\\[([\\s\\S]*?)\\]`).exec(src);
    expect(m, `${name} not found in ${rel} — this check is reading the wrong thing`).not.toBeNull();
    return [...m![1].matchAll(/"([A-Z_]+)"/g)].map((x) => x[1]).sort();
  };

  const spawnDoor = listOf("lib/claudeCli.ts", "METERED_AUTH_VARS");
  const logDoor = listOf("lib/text/log.ts", "METERED_AUTH_ENV");
  console.log(`[text-log] spawn door strips ${spawnDoor.length}, log scrubs ${logDoor.length}`);

  // Assert the instrument before the result: a regex that matched nothing would
  // report two empty lists as equal.
  expect(spawnDoor.length, "the spawn door's list came back empty").toBeGreaterThan(2);
  expect(logDoor, "the log scrubs a different set of credentials than the spawn door strips").toEqual(spawnDoor);
});
