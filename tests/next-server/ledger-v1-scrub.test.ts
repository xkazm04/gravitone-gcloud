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
