// LANE — THE SOLE ENTRY POINT, PROVEN ABLE TO FAIL.
//
// eslint.config.mjs refuses a string or template naming a vendor LLM host
// (generativelanguage.googleapis.com, api.anthropic.com, api.openai.com) anywhere
// but lib/text, lib/imaging and the two pipeline verifiers named there. A gate
// that has only ever been green has not been shown to work, so this plants the
// violation - as stdin, under the path of a file that exists (the typed lint
// refuses a path no tsconfig covers), so nothing is written into the tree - and
// holds it red; then holds the allowlist green and the two
// files that used to carry bare POSTs clean.
import { resolve } from "node:path";

import { test, expect } from "@playwright/test";

type Message = { ruleId: string | null; message: string; fatal?: boolean };

// One engine for the file: the typed lint's project service takes ~15 s to load.
let eslint: import("eslint").ESLint | undefined;

/** Lint `source` as if it lived at `at`; the messages of the sole-entry rule. */
async function lintAs(at: string, source: string): Promise<Message[]> {
  const { ESLint } = await import("eslint");
  eslint ??= new ESLint();
  const [file] = await eslint.lintText(source, { filePath: resolve(at) });
  expect(file, `eslint produced no result for ${at}`).toBeDefined();
  // A parse failure would make every case below pass for the wrong reason.
  expect(file!.messages.filter((m) => m.ruleId === null), `${at} did not lint`).toEqual([]);
  return file!.messages.filter((m) => m.ruleId === "no-restricted-syntax");
}

const LITERAL = `export const u = "https://api.openai.com/v1/chat/completions";\n`;
const TEMPLATE = "export const u = (m: string) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;\n";
const ANTHROPIC = `export const u = 'https://api.anthropic.com/v1/messages';\n`;

test.describe.configure({ timeout: 120_000 });

test("sole entry: a vendor LLM host outside lib/text and lib/imaging is an error (literal, template, all three hosts)", async () => {
  for (const [name, src] of [["literal", LITERAL], ["template", TEMPLATE], ["anthropic", ANTHROPIC]] as const) {
    const m = await lintAs("lib/music-clip/gemini.ts", src);
    console.log(`[sole-entry] ${name} outside the allowlist -> ${m.length} finding(s)`);
    expect(m, `${name} was not refused`).toHaveLength(1);
    expect(m[0]!.message).toMatch(/lib\/text\/router\.ts/);
  }
  expect(await lintAs("pipeline/track-mirror/listen.mts", LITERAL)).toHaveLength(1);
});

test("sole entry: the engines, their two verifiers and the tests may name a host", async () => {
  for (const at of ["lib/text/log.ts", "lib/imaging/keyProbe.ts", "pipeline/verify-text-engine.mts", "pipeline/integration-imaging.mts", "tests/next-server/text-ollama.test.ts"]) {
    expect(await lintAs(at, TEMPLATE), `${at} should be allowed`).toHaveLength(0);
  }
});

test("sole entry: a near miss is not a violation (the dots are literal)", async () => {
  expect(await lintAs("lib/music-clip/gemini.ts", `export const u = "api-openai-com";\n`)).toHaveLength(0);
});
