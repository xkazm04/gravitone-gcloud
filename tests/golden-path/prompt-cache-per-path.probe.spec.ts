// LANE — A MISSING SYSTEM PROMPT IS REPORTED, EVEN AFTER ANOTHER cwd READ ONE (static).
//
// The three turn assemblers read their system prompt from `<cwd>/pipeline/`.
// recalibrate and frames cache it per ABSOLUTE PATH, for the reason
// lib/turns/assemble/recalibrate.ts gives: a single module variable makes "the
// file is missing" observable only until anything has read it once. research
// still held one module-wide variable, so a process whose cwd has no
// pipeline/ was served the prompt another directory had read. This pins all
// three doors to the same rule: read from a cwd that has the file, move to one
// that does not, and the second read must refuse.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { test, expect } from "@playwright/test";

import { framesSystemPrompt } from "@/lib/turns/assemble/frames";
import { recalibrateSystemPrompt, PromptUnavailable as RecalibratePromptUnavailable } from "@/lib/turns/assemble/recalibrate";
import { PromptUnavailable as ResearchPromptUnavailable, systemPrompt as researchSystemPrompt } from "@/lib/turns/assemble/research";

async function inEmptyCwd<T>(fn: () => Promise<T>): Promise<T> {
  const home = process.cwd();
  const empty = mkdtempSync(path.join(tmpdir(), "gravitone-nopipeline-"));
  try {
    process.chdir(empty);
    return await fn();
  } finally {
    process.chdir(home);
    rmSync(empty, { recursive: true, force: true });
  }
}

const DOORS = [
  { name: "research", read: researchSystemPrompt, refusal: ResearchPromptUnavailable as (new (...a: never[]) => Error) | null },
  { name: "recalibrate", read: recalibrateSystemPrompt, refusal: RecalibratePromptUnavailable as (new (...a: never[]) => Error) | null },
  // frames throws the raw read error by design (its header); any refusal will do.
  { name: "frames", read: framesSystemPrompt, refusal: null },
];

for (const door of DOORS) {
  test(`${door.name}: a cwd without pipeline/ refuses, after the repo's prompt was read`, async () => {
    const first = await door.read();
    expect(first.length, "the repo's own prompt should read").toBeGreaterThan(0);
    const err = await inEmptyCwd(async () => {
      try {
        await door.read();
        return null;
      } catch (e) {
        return e;
      }
    });
    console.log(`[prompt-cache] ${door.name} in an empty cwd -> ${err === null ? "served (cached)" : (err as Error).constructor.name}`);
    expect(err, `${door.name} served a prompt from a cwd that has none`).not.toBe(null);
    if (door.refusal) expect(err).toBeInstanceOf(door.refusal);
  });
}
