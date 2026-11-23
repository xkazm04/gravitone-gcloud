import { describe, expect, it } from "vitest";

import { findRow, PRICE_TABLE, type PriceRow } from "@gt/kernel/pricing/table";
import { quote, rateEnding } from "@gt/kernel/pricing/quote";
import { PRICES } from "../../lib/imaging/pricing.ts";
import { textPriceTable } from "../../lib/text/pricing.ts";
import { MUSIC_PRICES } from "../../lib/music/pricing.ts";

// ONE PRICE PER VENDOR (spend-and-pricing). The kernel table prices receipts and run ceilings; the
// four v1 tables in lib/ still price the calls the meters gate. Two tables for one fact drift, and
// they had: the kernel said ElevenLabs compose and sfx were "never measured" a month after lib had
// measured them, and named the studio's High rate after the studio moved to Medium. A receipt
// priced from one and a meter booked from the other disagree in front of the operator. Every row
// both tables carry must say the same figure; where the two read a figure differently on purpose,
// the difference is named here with its reason, so a new one cannot hide among them.

/** Rows the two sides read differently on purpose, by key, with why. */
const DECLARED: Readonly<Record<string, string>> = {
  // A seat quota, not a bill: lib books $0 so a USD ceiling can still be checked; the kernel keeps it
  // unpriced so a receipt never calls it free (the catalog's fallback books the $0).
  "codex/codex-image-gen/image": "seat quota",
};

const perUnit = (r: PriceRow): number | undefined => (r.usd === undefined ? undefined : r.usd / r.per);
const same = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? a === b : Math.abs(a - b) < 1e-12);

function divergences(): string[] {
  const out: string[] = [];
  const check = (key: string, kernel: number | undefined, lib: number | undefined) => {
    if (same(kernel, lib) || key in DECLARED) return;
    out.push(`${key}: kernel ${kernel ?? "unpriced"} vs lib ${lib ?? "unpriced"}`);
  };
  for (const p of PRICES) {
    if (p.bills !== "per-image") continue;
    const k = findRow(PRICE_TABLE, p.provider, p.model, "image");
    if (k === undefined && p.usdPerImage !== undefined) out.push(`${p.provider}/${p.model}/image: lib prices ${p.usdPerImage}, the kernel has no row`);
    if (k !== undefined) check(`${p.provider}/${p.model}/image`, perUnit(k), p.usdPerImage);
  }
  for (const t of textPriceTable()) {
    for (const [unit, lib] of [["input-token", t.usdPerMInput], ["output-token", t.usdPerMOutput]] as const) {
      const k = findRow(PRICE_TABLE, t.provider, t.model, unit);
      if (k === undefined) {
        // A rate lib bills by that the kernel cannot quote: the receipt reads unpriced while the meter books a figure.
        if (lib !== undefined) out.push(`${t.provider}/${t.model}/${unit}: lib prices ${lib}, the kernel has no row`);
        continue;
      }
      const kUsd = perUnit(k);
      check(`${t.provider}/${t.model}/${unit}`, kUsd === undefined ? undefined : kUsd * 1_000_000, lib);
      if (k.validUntil !== t.validUntil) out.push(`${t.provider}/${t.model}/${unit}: kernel ends ${k.validUntil ?? "never"}, lib ends ${t.validUntil ?? "never"}`);
    }
  }
  for (const m of MUSIC_PRICES) {
    if (m.usdPerCharacter !== undefined) {
      const k = findRow(PRICE_TABLE, `${m.vendor}-voice`, m.model, "character") ?? findRow(PRICE_TABLE, m.vendor, m.model, "character");
      if (k !== undefined) check(`${m.vendor}/${m.model}/character`, perUnit(k), m.usdPerCharacter);
    }
    // Credits are not dollars, so a credit measurement cannot be compared as a figure - but a kernel
    // row that still says "never measured" beside a lib measurement is the drift this file exists for.
    if (m.creditsPerSecond !== undefined && m.creditsPerSecond > 0) {
      const k = PRICE_TABLE.find((r) => r.provider === m.vendor && r.model.endsWith(`/${m.op}`) && r.unit === "audio-second") ?? findRow(PRICE_TABLE, m.vendor, m.model, "audio-second");
      if (k === undefined) out.push(`${m.vendor}/${m.op}: lib measured ${m.creditsPerSecond} credits/s, kernel has no row`);
      else if (!k.source.includes(String(m.creditsPerSecond))) out.push(`${m.vendor}/${m.op}: lib measured ${m.creditsPerSecond} credits/s (${m.checked}), the kernel row does not cite it`);
    }
  }
  return out;
}

describe("the kernel price table and the tables that price real calls", () => {
  it("say the same figure for every row they share", () => {
    expect(divergences()).toEqual([]);
  });

  it("every declared exception is still a real difference (a fixed one is deleted from the list)", () => {
    for (const key of Object.keys(DECLARED)) {
      const [provider, model, unit] = key.split("/") as [string, string, "image"];
      const k = findRow(PRICE_TABLE, provider, model, unit);
      const lib = PRICES.find((p) => p.provider === provider && p.model === model);
      expect(k, key).toBeDefined();
      expect(same(k === undefined ? undefined : perUnit(k), lib?.usdPerImage), key).toBe(false);
    }
  });

  it("catches a planted divergence", () => {
    const row = PRICE_TABLE.find((r) => r.provider === "leonardo-flare" && r.unit === "image");
    expect(row?.usd).toBeDefined();
    const planted = { ...row!, usd: (row!.usd ?? 0) * 2 };
    const lib = PRICES.find((p) => p.provider === "leonardo-flare");
    expect(same(perUnit(planted), lib?.usdPerImage)).toBe(false);
  });
});

describe("a dated rate says it is ending, on every quote it prices, for its last month", () => {
  const flash = PRICE_TABLE.find((r) => r.model === "gemini-3.8-flash" && r.usd !== undefined && r.validUntil !== undefined);

  it("names the end and the days left 30 days out, and nothing before that", () => {
    expect(flash).toBeDefined();
    expect(rateEnding(flash!, "2026-12-01")).toBe(30);
    expect(rateEnding(flash!, "2026-11-22")).toBeUndefined();
    expect(rateEnding(flash!, "2026-12-31")).toBe(0);
    expect(rateEnding(flash!, "2027-01-01")).toBeUndefined();
  });

  it("the quote's own note carries it, so receipts and dry-runs show it", () => {
    const q = quote({ provider: flash!.provider, model: flash!.model, usage: { [flash!.unit]: 1000 }, on: "2026-12-17" });
    expect(q.basis).toBe("estimated");
    expect(q.note).toContain("the rate ends 2026-12-31, 14 days out");
    const early = quote({ provider: flash!.provider, model: flash!.model, usage: { [flash!.unit]: 1000 }, on: "2026-11-22" });
    expect(early.note).not.toContain("the rate ends");
  });
});
