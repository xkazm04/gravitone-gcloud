// VENDOR TEXT IN THE HASH-CHAINED LEDGER: a credential in a vendor's error or log line is masked
// and a runaway one is capped before it becomes event data, while the event KEY still comes from
// the raw text - so rows appended before the scrub are not appended again.

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { facts, VENDOR_TEXT_MAX } from "../../lib/ledger/v1/facts.ts";
import type { ProjectCtx } from "../../lib/ledger/v1/types.ts";

const ctx = { now: new Date("2026-12-08T00:00:00Z"), universe: "real" } as unknown as ProjectCtx;
const ACTOR = { kind: "machine", id: "engine" } as const;
const subject = { kind: "run", id: "r1" };
const line = (msg: string) => [{ at: "2026-12-08T00:00:01.000Z", msg }];
const run = (msg: string) => facts("t", ctx).logged("r1", line(msg), { actor: ACTOR, subject });

describe("vendorText through logged", () => {
  it("stores a key-shaped token redacted", () => {
    const [e] = run("401 from vendor: api_key=sk-live-abcdef1234567890 rejected; Authorization: Bearer abc.def.ghi");
    const note = String(e?.data?.note);
    expect(note).not.toContain("sk-live-abcdef1234567890");
    expect(note).not.toContain("abc.def.ghi");
    expect(note).toContain("[redacted]");
  });

  it("caps a 100 KB line", () => {
    const [e] = run("x".repeat(100_000));
    expect(String(e?.data?.note).length).toBeLessThanOrEqual(VENDOR_TEXT_MAX);
  });

  it("keys from the raw text: the same record ingested twice yields one key, and it is not the scrubbed text's", () => {
    const raw = "token=SECRETVALUE123 failed";
    const a = run(raw)[0];
    const b = run(raw)[0];
    expect(a?.key).toBe(b?.key);
    const other = run("token=[redacted] failed")[0];
    expect(other?.key).not.toBe(a?.key);
  });
});

// THE REMAINING SOURCES: articles, publish, strips, suno, turns and training each write a vendor's
// error (or a log line) into event data. Left raw on purpose: an operator's own rejection / rework /
// verdict note (articles, strips), a suno clip or job title, the spend meter's `basis`, and the
// "gone" sentence turns.ts composes itself - none of those is vendor output.
describe("vendorText through the remaining sources", () => {
  const SECRET = "sk-live-abcdef1234567890";
  const raw = `502 from vendor: api_key=${SECRET} rejected`;
  const T0 = "2026-12-08T00:00:01.000Z";

  const cases: ReadonlyArray<{ name: string; events: () => Promise<ReadonlyArray<{ data?: unknown }>> }> = [
    {
      name: "articles",
      events: async () => {
        const { projectArticles } = await import("../../lib/ledger/v1/sources/articles.ts");
        const run = { id: "a1", model: "m", topic: { kind: "free", text: "t" }, createdAt: T0, steps: [], status: "failed", error: raw };
        return projectArticles({ runs: [{ run, driving: false }], skipped: [] } as never, ctx).events;
      },
    },
    {
      name: "publish",
      events: async () => {
        const { projectPublish } = await import("../../lib/ledger/v1/sources/publish.ts");
        const slot = { id: "s1", projectId: "p", channelId: "c", exportId: "e", title: "t", createdAt: T0, publishAt: T0, status: "failed", error: raw, missedAt: null };
        return projectPublish({ schedule: { slots: [slot] }, publications: { publications: [] }, metrics: { snapshots: [] } } as never, ctx).events;
      },
    },
    {
      name: "strips",
      events: async () => {
        const { projectStrips } = await import("../../lib/ledger/v1/sources/strips.ts");
        const card = { id: "c1", status: "render-failed", lane: "seat.text", case: "k", approach: "a", error: raw };
        const run = { id: "r1", at: T0, cards: [card] };
        return projectStrips({ runs: [{ run, verdicts: [] }], skipped: [] } as never, ctx).events;
      },
    },
    {
      name: "suno",
      events: async () => {
        const { projectSuno } = await import("../../lib/ledger/v1/sources/suno.ts");
        const job = { id: "j1", proposalId: "p1", fields: { style: "s" }, models: [], state: "failed", enqueuedAt: 1, endedAt: 2, error: raw, clipIds: [] };
        return projectSuno({ queue: { running: false, interrupted: raw }, proposals: [], jobs: [job], clips: [] } as never, ctx).events;
      },
    },
    {
      name: "turns",
      events: async () => {
        const { projectTurns } = await import("../../lib/ledger/v1/sources/turns.ts");
        const rec = { id: "t1", projectId: "p", kind: "k", turn: "x", status: "failed", startedAt: T0, endedAt: T0, error: { kind: "vendor", message: raw } };
        return projectTurns({ turns: [{ rec, owner: "alive" }], skipped: [] } as never, ctx).events;
      },
    },
    {
      name: "training",
      events: async () => {
        const { projectTraining } = await import("../../lib/ledger/v1/sources/training.ts");
        const pair = { id: "p1", scene: "s", judge_pick: "tie", gemini_error: raw };
        const cycle = { id: "c1", at: T0, dimension: "d", subject: "s", status: "committed", media: "image", improvements: [{ id: "i1", technique: "t", pairs: [pair] }], log: [{ at: T0, msg: `commit: ${raw}` }] };
        return projectTraining({ cycles: [{ cycle, verdicts: [] }], skipped: [] } as never, ctx).events;
      },
    },
  ];

  for (const c of cases) {
    it(`${c.name}: a key-shaped token is redacted in event data`, async () => {
      const events = await c.events();
      const text = JSON.stringify(events.map((e) => e.data));
      expect(text).toContain("[redacted]");
      expect(text).not.toContain(SECRET);
    });
  }
});
