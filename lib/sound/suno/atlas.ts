// THE SUNO v6 ATLAS - three one-shot-hit recipes per house genre, served as one self-contained
// HTML page the operator generates from by hand on suno.com, with in-page verdicts that export as
// JSON and come back here (spark suno-prompt-atlas, 2026-11-21; design brief in
// .vault/Spark/ideas/suno-prompt-atlas.md, research in .vault/Spark/research/suno-v6-prompting-2026-11-21.md).
//
// THE LIMITS ARE v6's: style 1000 characters, lyrics box 5000 (UI counters, research section 1).
// The atlas is refused whole at the first bad path, never half-rendered.
//
// THE VERDICT STORE is append-only: a verdict is one judgement at one instant, deduped by
// recipe id + `at`, so re-ingesting the same export adds nothing. A TALLY counts the latest
// verdict per (recipe, songId): the page holds one verdict per recipe and a re-judgement of the
// same take replaces the earlier one, while a new take (a new song id) is a new data point.
//
// No Suno call, no spend: this module reads and writes local JSON and HTML only.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";

export const STYLE_MAX = 1000;
export const STRUCTURE_MAX = 5000;
export const STORAGE_KEY = "gt-suno-atlas-v1";

const RECIPE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*-[abc]$/;
const pct = z.number().int().min(0).max(100);

const recipeSchema = z.strictObject({
  id: z.string().regex(RECIPE_ID, "a recipe id is <genre-slug>-a|b|c"),
  angle: z.string().trim().min(1).max(60),
  style: z.string().trim().min(1).max(STYLE_MAX),
  structure: z.string().max(STRUCTURE_MAX),
  exclude: z.string().trim().max(200),
  instrumental: z.boolean(),
  weirdness: pct,
  styleInfluence: pct,
  why: z.string().trim().max(300),
});

const genreSchema = z.strictObject({
  genre: z.string().trim().min(1).max(60),
  grounding: z.array(z.string().trim().min(1).max(80)).max(50),
  recipes: z.array(recipeSchema).min(1).max(3),
});

export const atlasSchema = z.strictObject({
  version: z.literal(1),
  model: z.string().trim().min(1).max(20),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "asOf is YYYY-MM-DD"),
  settings: z.strictObject({ variety: z.number().int().min(0).max(100), note: z.string().trim().max(300).optional() }),
  genres: z.array(genreSchema).min(1).max(60),
});

export type Atlas = z.output<typeof atlasSchema>;
export type AtlasGenre = Atlas["genres"][number];
export type AtlasRecipe = AtlasGenre["recipes"][number];

export const VERDICTS = ["hit", "asset", "near", "miss"] as const;
export type VerdictWord = (typeof VERDICTS)[number];

const verdictSchema = z.strictObject({
  recipe: z.string().regex(RECIPE_ID),
  genre: z.string().trim().min(1).max(60),
  verdict: z.enum(VERDICTS),
  note: z.string().trim().max(2000).optional(),
  songId: z.string().trim().min(1).max(80).optional(),
  at: z.string().datetime({ offset: true }),
});
export type AtlasVerdict = z.output<typeof verdictSchema>;

export const verdictExportSchema = z.strictObject({
  version: z.literal(1),
  exportedAt: z.string().datetime({ offset: true }),
  verdicts: z.array(verdictSchema).max(5000),
});

export const verdictStoreSchema = z.strictObject({
  version: z.literal(1),
  verdicts: z.array(verdictSchema),
});
export type VerdictStore = z.output<typeof verdictStoreSchema>;

function firstIssue(label: string, e: z.ZodError): string {
  const i = e.issues[0]!;
  return `${label} ${i.path.join(".") || "(root)"}: ${i.message}`;
}

/** The atlas, or the door's sentence naming the first bad path. */
export function parseAtlas(raw: unknown): Result<Atlas> {
  const r = atlasSchema.safeParse(raw);
  if (!r.success) return err("invalid", firstIssue("atlas", r.error));
  const seen = new Set<string>();
  for (const [gi, g] of r.data.genres.entries()) {
    for (const [ri, rec] of g.recipes.entries()) {
      if (seen.has(rec.id)) return err("invalid", `atlas genres.${gi}.recipes.${ri}.id: ${rec.id} is listed twice`);
      seen.add(rec.id);
    }
  }
  return ok(r.data);
}

export function parseVerdictExport(raw: unknown): Result<AtlasVerdict[]> {
  const r = verdictExportSchema.safeParse(raw);
  return r.success ? ok(r.data.verdicts) : err("invalid", firstIssue("export", r.error));
}

export function parseVerdictStore(raw: unknown): Result<VerdictStore> {
  const r = verdictStoreSchema.safeParse(raw);
  return r.success ? ok(r.data) : err("invalid", firstIssue("store", r.error));
}

const verdictKey = (v: AtlasVerdict): string => `${v.recipe}\u0000${v.at}`;

/** Appends the verdicts the store does not already hold (recipe id + `at`), in the order given. */
export function mergeVerdicts(store: VerdictStore, incoming: readonly AtlasVerdict[]): { store: VerdictStore; added: number; skipped: number } {
  const seen = new Set(store.verdicts.map(verdictKey));
  const fresh: AtlasVerdict[] = [];
  for (const v of incoming) {
    const k = verdictKey(v);
    if (seen.has(k)) continue;
    seen.add(k);
    fresh.push(v);
  }
  return { store: { version: 1, verdicts: [...store.verdicts, ...fresh] }, added: fresh.length, skipped: incoming.length - fresh.length };
}

export interface TallyRow {
  label: string;
  hit: number;
  asset: number;
  near: number;
  miss: number;
  total: number;
}
export interface Tallies {
  byGenre: TallyRow[];
  byAngle: TallyRow[];
}

/** The latest verdict per (recipe, songId), counted per genre and per angle. An angle is labelled
 *  from the atlas when the recipe is in it, else by the recipe id. */
export function tallyVerdicts(verdicts: readonly AtlasVerdict[], atlas?: Atlas): Tallies {
  const latest = new Map<string, AtlasVerdict>();
  for (const v of verdicts) {
    const k = `${v.recipe}\u0000${v.songId ?? ""}`;
    const prior = latest.get(k);
    if (!prior || Date.parse(v.at) >= Date.parse(prior.at)) latest.set(k, v);
  }
  const angles = new Map<string, string>();
  for (const g of atlas?.genres ?? []) for (const r of g.recipes) angles.set(r.id, `${g.genre} / ${r.angle}`);
  const genre = new Map<string, TallyRow>();
  const angle = new Map<string, TallyRow>();
  const bump = (m: Map<string, TallyRow>, label: string, w: VerdictWord): void => {
    const row = m.get(label) ?? { label, hit: 0, asset: 0, near: 0, miss: 0, total: 0 };
    row[w] += 1;
    row.total += 1;
    m.set(label, row);
  };
  for (const v of latest.values()) {
    bump(genre, v.genre, v.verdict);
    bump(angle, angles.get(v.recipe) ?? v.recipe, v.verdict);
  }
  const sorted = (m: Map<string, TallyRow>): TallyRow[] => [...m.values()].sort((a, b) => a.label.localeCompare(b.label));
  return { byGenre: sorted(genre), byAngle: sorted(angle) };
}

export function formatTallies(t: Tallies): string[] {
  const line = (r: TallyRow): string => `  ${r.label}: Hit ${r.hit} · Asset ${r.asset} · Near ${r.near} · Miss ${r.miss} (${r.total})`;
  if (t.byGenre.length === 0) return ["no verdicts"];
  return ["by genre", ...t.byGenre.map(line), "by angle", ...t.byAngle.map(line)];
}

// ---- the page -------------------------------------------------------------------------------

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const slug = (s: string): string => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "genre";

const FIELD_MAX = { style: STYLE_MAX, structure: STRUCTURE_MAX, exclude: 200 } as const;

function block(recipe: AtlasRecipe, field: "style" | "structure" | "exclude", label: string): string {
  const value = recipe[field];
  const pid = `${recipe.id}-${field}`;
  return `<div class="block"><div class="block-head"><span class="block-label">${label}</span><span class="chars">${value.length}/${FIELD_MAX[field]}</span>`
    + `<button type="button" class="copy" data-copy="${pid}" aria-label="Copy ${label.toLowerCase()} of ${esc(recipe.id)}">Copy</button></div>`
    + `<pre id="${pid}" class="field${value ? "" : " empty"}">${value ? esc(value) : "-"}</pre></div>`;
}

function card(g: AtlasGenre, gslug: string, r: AtlasRecipe): string {
  const verdicts = VERDICTS.map((w) => `<button type="button" class="vbtn v-${w}" data-v="${w}" aria-pressed="false">${w[0]!.toUpperCase()}${w.slice(1)}</button>`).join("");
  return `<article class="card" id="r-${r.id}" data-recipe="${r.id}" data-genre="${esc(g.genre)}" data-gslug="${gslug}">`
    + `<header class="card-head"><code class="rid">${r.id}</code><h3>${esc(r.angle)}</h3>`
    + `<span class="chip${r.instrumental ? " chip-inst" : ""}">${r.instrumental ? "Instrumental" : "Vocal"}</span></header>`
    + `<dl class="sliders"><div><dt>Weirdness</dt><dd>${r.weirdness}</dd></div><div><dt>Style influence</dt><dd>${r.styleInfluence}</dd></div></dl>`
    + block(r, "style", "Style") + block(r, "structure", "Structure") + block(r, "exclude", "Exclude")
    + (r.why ? `<p class="why">${esc(r.why)}</p>` : "")
    + `<div class="verdict" role="group" aria-label="Verdict for ${r.id}">${verdicts}</div>`
    + `<label class="fld"><span>Note</span><textarea class="note" rows="2"></textarea></label>`
    + `<label class="fld"><span>Suno song id</span><input class="song" type="text" inputmode="text" autocomplete="off" spellcheck="false"></label>`
    + `</article>`;
}

/** The page, from the atlas and the template's four slots. */
export function renderAtlasHtml(atlas: Atlas, template: string): Result<string> {
  const slots = ["<!--ATLAS:HEADER-->", "<!--ATLAS:INDEX-->", "<!--ATLAS:BODY-->", "__ATLAS_KEY__"];
  for (const s of slots) if (template.split(s).length !== 2) return err("invalid", `template: slot ${s} must appear exactly once`);
  const used = new Set<string>();
  const slugs = atlas.genres.map((g) => {
    let s = slug(g.genre);
    for (let n = 2; used.has(s); n++) s = `${slug(g.genre)}-${n}`;
    used.add(s);
    return s;
  });
  const recipes = atlas.genres.reduce((n, g) => n + g.recipes.length, 0);
  const header = `<h1>Suno ${esc(atlas.model)} atlas</h1><dl class="meta"><div><dt>As of</dt><dd>${esc(atlas.asOf)}</dd></div>`
    + `<div><dt>Model</dt><dd>${esc(atlas.model)}</dd></div><div><dt>Variety</dt><dd>${atlas.settings.variety}</dd></div>`
    + `<div><dt>Recipes</dt><dd>${recipes}</dd></div></dl>`
    + (atlas.settings.note ? `<p class="setnote">${esc(atlas.settings.note)}</p>` : "");
  const index = atlas.genres.map((g, i) => `<li><a href="#g-${slugs[i]!}">${esc(g.genre)}</a>`
    + ` <span class="count" data-count="${slugs[i]!}" data-of="${g.recipes.length}" aria-label="judged">0/${g.recipes.length}</span></li>`).join("");
  const body = atlas.genres.map((g, i) => `<section class="genre" id="g-${slugs[i]!}"><h2>${esc(g.genre)}</h2>`
    + (g.grounding.length ? `<p class="grounding"><span>Grounding</span> ${g.grounding.map((id) => `<code>${esc(id)}</code>`).join(" ")}</p>` : "")
    + `<div class="cards">${g.recipes.map((r) => card(g, slugs[i]!, r)).join("")}</div></section>`).join("");
  // The key goes in first: atlas text is escaped, so it can carry no `<!--` slot, but it can carry
  // an underscore run.
  const html = template
    .replace("__ATLAS_KEY__", () => STORAGE_KEY)
    .replace("<!--ATLAS:HEADER-->", () => header)
    .replace("<!--ATLAS:INDEX-->", () => `<ol class="index">${index}</ol>`)
    .replace("<!--ATLAS:BODY-->", () => body);
  return ok(html);
}

// ---- the files ------------------------------------------------------------------------------

async function readJson(path: string): Promise<Result<unknown>> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? err("not-found", `${path}: no such file`) : err("unavailable", `${path}: ${(e as Error).message}`);
  }
  try {
    return ok(JSON.parse(text.replace(/^﻿/, "")) as unknown);
  } catch (e) {
    return err("invalid", `${path}: ${(e as Error).message}`);
  }
}

export async function readAtlasFile(path: string): Promise<Result<Atlas>> {
  const raw = await readJson(path);
  return raw.ok ? parseAtlas(raw.value) : raw;
}

/** The store, or an empty one when the file does not exist yet. */
export async function readVerdictStore(path: string): Promise<Result<VerdictStore>> {
  const raw = await readJson(path);
  if (!raw.ok) return raw.error.code === "not-found" ? ok({ version: 1, verdicts: [] }) : raw;
  return parseVerdictStore(raw.value);
}

export async function renderAtlasFile(o: { in: string; out: string; template: string }): Promise<Result<{ bytes: number; recipes: number }>> {
  const atlas = await readAtlasFile(o.in);
  if (!atlas.ok) return atlas;
  const html = renderAtlasHtml(atlas.value, await readFile(o.template, "utf8"));
  if (!html.ok) return html;
  await mkdir(dirname(o.out), { recursive: true });
  await writeFile(o.out, html.value, "utf8");
  return ok({ bytes: Buffer.byteLength(html.value, "utf8"), recipes: atlas.value.genres.reduce((n, g) => n + g.recipes.length, 0) });
}

export async function ingestVerdictsFile(o: { from: string; into: string }): Promise<Result<{ added: number; skipped: number; store: VerdictStore }>> {
  const raw = await readJson(o.from);
  if (!raw.ok) return raw;
  const incoming = parseVerdictExport(raw.value);
  if (!incoming.ok) return incoming;
  const store = await readVerdictStore(o.into);
  if (!store.ok) return store;
  const merged = mergeVerdicts(store.value, incoming.value);
  if (merged.added > 0) {
    await mkdir(dirname(o.into), { recursive: true });
    await writeFile(o.into, `${JSON.stringify(merged.store, null, 2)}\n`, "utf8");
  }
  return ok(merged);
}
