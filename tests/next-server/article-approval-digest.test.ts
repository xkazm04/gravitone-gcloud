// An approval names who approved and what they saw (lib/articles/humanActs.ts approveRun,
// lib/articles/landing.ts approvalDigest). Over a REAL run at the gate under the stub agent and the
// throwaway registry origin of tests/golden-path/_articles.ts: nothing leaves this machine.
//
// Pinned: the digest the act writes lands the run; a post edited after approval is refused with a
// sentence naming both digests; an approval written before digests existed still lands, and the
// landing record says it was not checked.

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { approveRun, createRun, defaultDeps, driveRun } from "../../lib/articles/engine.ts";
import { readRun } from "../../lib/articles/store.ts";
import type { ArticleRun } from "../../lib/articles/types.ts";
import { ARTICLE_ENV, articleSandbox, type ArticleSandbox } from "../golden-path/_articles.ts";

const saved = new Map(ARTICLE_ENV.map((k) => [k, process.env[k]]));
let box: ArticleSandbox;
beforeAll(() => {
  box = articleSandbox();
}, 30_000);
afterAll(() => {
  box.cleanup();
  for (const [k, v] of saved) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const deps = () => defaultDeps({ render: false });
const WHO = { kind: "operator", id: "digest-test" } as const;

async function approved(text: string): Promise<ArticleRun> {
  const run = await createRun({ topic: { kind: "free", text } }, deps());
  const gate = await driveRun(run.id, deps());
  expect(gate.status, gate.error).toBe("awaiting-approval");
  return approveRun(run.id, ["p1"], deps(), WHO);
}

describe("an approval at the gate", () => {
  it("records its actor and a digest, and a post unchanged since lands", { timeout: 180_000 }, async () => {
    const a = await approved("the digest tax");
    expect(a.approval?.by).toEqual(WHO);
    expect(a.approval?.digest).toMatch(/^[0-9a-f]{64}$/);
    const landed = await driveRun(a.id, deps());
    expect(landed.status, landed.error).toBe("landed");
    expect(landed.landing?.approvalNote).toBeUndefined();
  });

  it("is refused at landing when the post changed after it, naming both digests", { timeout: 180_000 }, async () => {
    const a = await approved("the edited tax");
    const file = path.join(box.store, a.id, "post", "post.md");
    writeFileSync(file, `${readFileSync(file, "utf8")}\nAn edit made after the approval.\n`);
    const r = await driveRun(a.id, deps());
    expect(r.status).toBe("failed");
    const now = (await readRun(a.id)).error ?? "";
    expect(now).toContain(`approved ${a.approval?.digest}`);
    expect(now).toMatch(/on disk [0-9a-f]{64}/);
    expect(now).not.toContain(`on disk ${a.approval?.digest}`);
  });

  it("written before digests existed still lands, and the landing record says it was not checked", { timeout: 180_000 }, async () => {
    const a = await approved("the legacy tax");
    const file = path.join(box.store, a.id, "run.json");
    const json = JSON.parse(readFileSync(file, "utf8")) as ArticleRun;
    delete json.approval?.digest;
    delete json.approval?.by;
    writeFileSync(file, JSON.stringify(json, null, 2));
    const landed = await driveRun(a.id, deps());
    expect(landed.status, landed.error).toBe("landed");
    expect(landed.landing?.approvalNote).toMatch(/before approvals carried a digest/);
    expect(landed.approval?.digest).toBeUndefined();
  });
});
