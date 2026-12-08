// A CALL THE VENDOR ANSWERED AND BILLED IS BOOKED EVEN IF OUR ADAPTER THEN CRASHES (W2-B).
// Through the real router and the real Leonardo adapter over a stubbed fetch: the start answers 200
// with a body the adapter cannot read (JSON null), so it throws a plain TypeError. Nothing leaves the
// process, no key that works.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { __resetBudget, spendRows } from "../../lib/imaging/budget.ts";
import { ImagingError, presumedBilled } from "../../lib/imaging/errors.ts";
import { generate } from "../../lib/imaging/router.ts";

const KEEP = ["SPEND_STORE", "IMAGING_ENV", "LOCAL_BINARIES", "LEONARDO_API_KEY", "GOOGLE_AI_API_KEY", "OLLAMA_HOST"] as const;
const saved = Object.fromEntries(KEEP.map((k) => [k, process.env[k]]));

beforeEach(() => {
  for (const k of KEEP) delete process.env[k];
  process.env["SPEND_STORE"] = "memory";
  process.env["IMAGING_ENV"] = "dev";
  process.env["LOCAL_BINARIES"] = "off";
  process.env["LEONARDO_API_KEY"] = "probe-key-not-real-0123";
  __resetBudget();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const k of KEEP) {
    const v = saved[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const ask = () => generate({ prompt: "a lighthouse at dusk", aspect: "16:9", count: 1, prefer: "leonardo" });

describe("an adapter that crashes after the vendor answered", () => {
  it("books the call as billed and names the adapter, not the vendor", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      urls.push(String(input));
      return new Response("null", { status: 200, headers: { "content-type": "application/json" } });
    });
    const err = await ask().then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ImagingError);
    const e = err as ImagingError;
    expect(e.origin).toBe("adapter");
    expect(e.dispatched).toBe(true);
    expect(presumedBilled(e)).toBe(true);
    expect(e.message).toMatch(/adapter failed on its answer/);
    expect(urls).toHaveLength(1);
    const rows = await spendRows();
    expect(rows.filter((r) => r.provider === "leonardo" && r.outcome === "failed")).toHaveLength(1);
  });

  it("a crash with no answer at all stays unbilled and blames no one", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    const e = (await ask().then(
      () => undefined,
      (x: unknown) => x,
    )) as ImagingError;
    expect(e.origin).toBe("vendor");
    expect(e.dispatched).toBe(false);
    expect(await spendRows()).toHaveLength(0);
  });
});
