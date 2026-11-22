import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { append } from "@gt/kernel/events";
import { openKernel, type Kernel } from "@gt/kernel/kernel";

import { standingIn } from "../src/publish/standing.ts";

// THE WINDOW COUNTS ONLY ATTEMPTS THAT REACHED FOR THE PLATFORM (publish-producers/measurement-
// honesty). DRY is the default, so rehearsals are most of a channel's ledger; when they were
// filtered AFTER the LIMIT, 200 of them pushed every real attempt out of the window and the Floor's
// readiness read "never worked". And a window that fills with failures before it finds a success
// says so: the count is a floor, not the total.

const dir = mkdtempSync(path.join(tmpdir(), "gt-standing-window-"));
const opened: Kernel[] = [];
afterAll(() => {
  for (const k of opened) k.close();
  rmSync(dir, { recursive: true, force: true });
});

let n = 0;
function kernelWith(events: readonly { type: "publish" | "slot.fail"; data: Record<string, unknown> }[]): Kernel {
  const k = openKernel(path.join(dir, `s-${++n}.sqlite`));
  if (!k.ok) throw k.error;
  const w = k.value.store.tx((t) => {
    for (const [i, e] of events.entries()) append(t, { actor: { kind: "machine", id: "test" }, type: e.type, subject: { kind: "slot", id: `sl-${i}` }, data: e.data });
  });
  if (!w.ok) throw w.error;
  opened.push(k.value);
  return k.value;
}

const real = (): { type: "publish"; data: Record<string, unknown> } => ({ type: "publish", data: { channel: "youtube" } });
const rehearsal = (): { type: "publish"; data: Record<string, unknown> } => ({ type: "publish", data: { channel: "youtube", dry: true } });
const failed = (error: string): { type: "slot.fail"; data: Record<string, unknown> } => ({ type: "slot.fail", data: { channel: "youtube", error } });

describe("a channel's standing over its ledger window", () => {
  it("201 rehearsals after one real publish do not push the success out of the window", () => {
    const k = kernelWith([real(), ...Array.from({ length: 201 }, rehearsal)]);
    const s = k.store.read((r) => standingIn(r, "youtube"));
    if (!s.ok) throw s.error;
    expect(s.value).toMatchObject({ attempts: 1, failuresSinceSuccess: 0, truncated: false });
    expect(s.value.lastSuccessAt).not.toBeNull();
  });

  it("a window full of failures with no success in it is truncated: a floor, not 'never worked'", () => {
    const k = kernelWith([real(), failed("upload: 403 quotaExceeded"), failed("upload: 403 quotaExceeded"), failed("auth: invalid_grant")]);
    const s = k.store.read((r) => standingIn(r, "youtube", 2));
    if (!s.ok) throw s.error;
    expect(s.value).toMatchObject({ attempts: 2, failuresSinceSuccess: 2, lastSuccessAt: null, truncated: true, lastError: "auth: invalid_grant" });
  });

  it("a short history with no success is not truncated: it never worked", () => {
    const k = kernelWith([failed("auth: invalid_grant")]);
    const s = k.store.read((r) => standingIn(r, "youtube", 2));
    if (!s.ok) throw s.error;
    expect(s.value).toMatchObject({ attempts: 1, lastSuccessAt: null, truncated: false });
  });
});
