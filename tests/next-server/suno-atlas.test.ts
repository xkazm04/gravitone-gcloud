// THE SUNO v6 ATLAS (spark suno-prompt-atlas, lib/sound/suno/atlas.ts). Pinned here:
//   · the sample renders to one page carrying every recipe id, the storage key and no slot left;
//   · a style past 1000 characters is refused whole, the sentence naming its path;
//   · an export ingests into a fresh store, a re-ingest of the same file adds nothing;
//   · tallies count the latest verdict per (recipe, song id), per genre and per angle.
// Local files only, in a temp dir: no store, no Suno call.

import { afterAll, describe, expect, it } from "vitest";

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  ingestVerdictsFile,
  parseAtlas,
  readVerdictStore,
  renderAtlasFile,
  STORAGE_KEY,
  tallyVerdicts,
  type Atlas,
  type AtlasVerdict,
} from "@/lib/sound/suno/atlas";

const ROOT = mkdtempSync(join(tmpdir(), "gt-suno-atlas-"));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const SAMPLE = join(process.cwd(), "knowledge/audio/suno-atlas/prompts.sample.json");
const TEMPLATE = join(process.cwd(), "pipeline/suno-atlas/page.html");
const sample = (): Atlas => JSON.parse(readFileSync(SAMPLE, "utf8")) as Atlas;

const v = (recipe: string, genre: string, verdict: AtlasVerdict["verdict"], at: string, extra: Partial<AtlasVerdict> = {}): AtlasVerdict => ({
  recipe,
  genre,
  verdict,
  at,
  ...extra,
});

describe("suno atlas render", () => {
  it("writes one page holding every recipe id", async () => {
    const out = join(ROOT, "atlas.html");
    const r = await renderAtlasFile({ in: SAMPLE, out, template: TEMPLATE });
    expect(r.ok).toBe(true);
    const html = readFileSync(out, "utf8");
    const ids = sample().genres.flatMap((g) => g.recipes.map((x) => x.id));
    expect(ids).toHaveLength(6);
    for (const id of ids) expect(html).toContain(`data-recipe="${id}"`);
    expect(html).toContain(STORAGE_KEY);
    expect(html).not.toMatch(/<!--ATLAS:|__ATLAS_KEY__/);
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).toContain("Liquid Drum &amp; Bass");
  });

  it("refuses a style past 1000 characters, naming its path", () => {
    const a = sample();
    a.genres[1]!.recipes[2]!.style = "x".repeat(1001);
    const r = parseAtlas(a);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("invalid");
      expect(r.error.message).toContain("genres.1.recipes.2.style");
    }
  });

  it("refuses a recipe id listed twice", () => {
    const a = sample();
    a.genres[1]!.recipes[0]!.id = "liquid-drum-and-bass-a";
    const r = parseAtlas(a);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain("genres.1.recipes.0.id");
  });
});

describe("suno atlas ingest", () => {
  const into = join(ROOT, "verdicts.json");
  const exportFile = join(ROOT, "atlas-verdicts.json");
  const verdicts = [
    v("liquid-drum-and-bass-a", "Liquid Drum & Bass", "hit", "2026-11-21T10:00:00.000Z", { songId: "s-1", note: "hook lands" }),
    v("liquid-drum-and-bass-b", "Liquid Drum & Bass", "asset", "2026-11-21T10:05:00.000Z"),
    v("boom-bap-a", "Boom Bap", "miss", "2026-11-21T10:10:00.000Z"),
  ];

  it("round-trips an export and dedupes a re-ingest", async () => {
    writeFileSync(exportFile, JSON.stringify({ version: 1, exportedAt: "2026-11-21T11:00:00.000Z", verdicts }));
    const first = await ingestVerdictsFile({ from: exportFile, into });
    expect(first.ok && first.value.added).toBe(3);
    const stored = await readVerdictStore(into);
    expect(stored.ok && stored.value.verdicts).toEqual(verdicts);

    const again = await ingestVerdictsFile({ from: exportFile, into });
    expect(again.ok && [again.value.added, again.value.skipped]).toEqual([0, 3]);
    const after = await readVerdictStore(into);
    expect(after.ok && after.value.verdicts).toHaveLength(3);
  });

  it("refuses an export with an unknown verdict word", async () => {
    const bad = join(ROOT, "bad.json");
    writeFileSync(bad, JSON.stringify({ version: 1, exportedAt: "2026-11-21T11:00:00.000Z", verdicts: [{ ...verdicts[0], verdict: "great" }] }));
    const r = await ingestVerdictsFile({ from: bad, into: join(ROOT, "untouched.json") });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain("verdicts.0.verdict");
  });
});

describe("suno atlas tallies", () => {
  it("counts the latest verdict per recipe and take, per genre and per angle", () => {
    const t = tallyVerdicts(
      [
        v("liquid-drum-and-bass-a", "Liquid Drum & Bass", "near", "2026-11-21T09:00:00.000Z"),
        v("liquid-drum-and-bass-a", "Liquid Drum & Bass", "hit", "2026-11-21T10:00:00.000Z"),
        v("liquid-drum-and-bass-a", "Liquid Drum & Bass", "asset", "2026-11-21T10:30:00.000Z", { songId: "take-2" }),
        v("liquid-drum-and-bass-c", "Liquid Drum & Bass", "miss", "2026-11-21T10:40:00.000Z"),
        v("boom-bap-b", "Boom Bap", "asset", "2026-11-21T11:00:00.000Z"),
        v("not-in-atlas-a", "Boom Bap", "near", "2026-11-21T11:10:00.000Z"),
      ],
      sample(),
    );
    expect(t.byGenre).toEqual([
      { label: "Boom Bap", hit: 0, asset: 1, near: 1, miss: 0, total: 2 },
      { label: "Liquid Drum & Bass", hit: 1, asset: 1, near: 0, miss: 1, total: 3 },
    ]);
    const angle = Object.fromEntries(t.byAngle.map((r) => [r.label, r]));
    expect(angle["Liquid Drum & Bass / Rolling Rhodes, warm sub, female hook"]).toMatchObject({ hit: 1, asset: 1, near: 0, total: 2 });
    expect(angle["Boom Bap / Instrumental beat tape"]).toMatchObject({ asset: 1, total: 1 });
    expect(angle["not-in-atlas-a"]).toMatchObject({ near: 1, total: 1 });
  });
});
