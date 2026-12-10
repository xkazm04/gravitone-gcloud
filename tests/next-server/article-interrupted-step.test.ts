// An abandoned step attempt is recorded, not overwritten (lib/articles/drive.ts `step`). A run.json
// whose driver died leaves a step `running`; the next driver keeps that attempt under
// `interrupted` before it starts its own, and never invents a cost for it. Stub agent, throwaway
// registry: nothing is spent.

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createRun, defaultDeps } from "../../lib/articles/engine.ts";
import { walk } from "../../lib/articles/drive.ts";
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

describe("a step found running by the next driver", () => {
  it("keeps the abandoned attempt, records no cost for it, and finishes", { timeout: 120_000 }, async () => {
    const run = await createRun({ topic: { kind: "free", text: "the abandoned tax" } }, deps());
    const file = path.join(box.store, run.id, "run.json");
    const planted = "2026-01-02T03:04:05.000Z";
    const json = JSON.parse(readFileSync(file, "utf8")) as ArticleRun;
    writeFileSync(file, JSON.stringify({ ...json, status: "researching", steps: [{ name: "research", status: "running", startedAt: planted }] }, null, 2));
    const r = await walk(run.id, deps(), "research");
    expect(r.ok, r.ok ? "" : r.message).toBe(true);
    const step = (await readRun(run.id)).steps.find((s) => s.name === "research");
    expect(step?.status).toBe("done");
    expect(step?.interrupted).toEqual([{ startedAt: planted }]);
    expect(step?.startedAt).not.toBe(planted);
    expect(step && "costUsd" in step && step.costUsd === 0, "an abandoned attempt is never costed at zero").toBe(false);
  });

  it("a step that was not running leaves no interrupted record", { timeout: 120_000 }, async () => {
    const run = await createRun({ topic: { kind: "free", text: "the clean tax" } }, deps());
    await walk(run.id, deps(), "research");
    const step = (await readRun(run.id)).steps.find((s) => s.name === "research");
    expect(step?.status).toBe("done");
    expect(step?.interrupted).toBeUndefined();
  });
});
