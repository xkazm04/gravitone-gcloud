// THE DESK - `desk/desk.json` drawn as ONE self-contained page, `desk/reel.html`: the owner's verdict page.
// He does not read Markdown or JSON, he judges on motion, and he asked that the verdict controls sit at the TOP
// of a card - so a card is: verbs, the clip, the words, one note line, in that order, always.
//
// The page is written once and decides nothing: no verdict is ever written here and none is pre-selected.
// Inline css and js (pipeline/rep/desk/page.css, page.js), no CDN, no remote font; the only URLs in the output
// are the https clips desk.json itself named. Media paths are relative to the page: the Director copies the
// clips beside it.
//
// THE RULES OF A STACK live on its element so the page script holds none of its own:
//   pick "one"  the stack's FIRST verb is exclusive - giving it to a card takes it back from the others;
//   cap         the capped word is `keep` when the stack has it, else the first verb; past the cap it is refused.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { deskDir, deskFile, isRepId } from "../../lib/rep/paths.ts";
import { RepError, VERDICT_STAGES, VERDICTS, type VerdictStage, type VerdictWord } from "../../lib/rep/types.ts";

export const DESK_KEYS = ["1", "2", "3"] as const;
export type DeskKey = (typeof DESK_KEYS)[number];

export interface DeskVerb {
  readonly word: VerdictWord;
  readonly label: string;
  readonly key: DeskKey;
}
export interface DeskItem {
  readonly id: string;
  readonly title: string;
  readonly lines?: readonly string[];
  /** Names of the text fields the owner may rewrite; a rewrite is saved as `text.<name>` of the verdict doc. */
  readonly editable?: readonly string[];
  readonly fields?: Readonly<Record<string, string>>;
  readonly video?: string;
  readonly image?: string;
  readonly facts?: readonly string[];
}
export interface DeskStack {
  readonly id: string;
  readonly title: string;
  readonly stage: VerdictStage;
  readonly pick?: "one" | "many";
  readonly cap?: number;
  readonly verbs: readonly DeskVerb[];
  readonly items: readonly DeskItem[];
  readonly empty?: string;
}
export interface Desk {
  readonly title: string;
  readonly stacks: readonly DeskStack[];
}

/** How a count of a verdict reads: "3 of 8 kept". */
const PAST: Readonly<Record<VerdictWord, string>> = { keep: "kept", pass: "passed", finish: "to finish", fix: "to fix", kill: "killed", rework: "to rework", drop: "dropped", pick: "picked" };
const TONE: Readonly<Record<VerdictWord, "ok" | "warn" | "bad" | "plain">> = { keep: "ok", pick: "ok", finish: "ok", fix: "warn", rework: "warn", pass: "plain", kill: "bad", drop: "bad" };

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const refuse = (where: string, what: string): never => {
  throw new RepError(`desk.json, ${where}: ${what}.`);
};
function text(x: unknown, where: string, what: string): string {
  if (typeof x !== "string" || x.trim() === "") refuse(where, `${what} is missing`);
  return (x as string).trim();
}
function texts(x: unknown, where: string, what: string): readonly string[] {
  if (!Array.isArray(x) || x.some((v) => typeof v !== "string")) refuse(where, `${what} is not a list of lines`);
  return (x as string[]).map((v) => v.trim()).filter((v) => v !== "");
}

/** A clip or a picture is a file beside the page or an https URL - never a disk path, never plain http. */
function media(x: unknown, where: string, what: string): string {
  const v = text(x, where, what);
  if (/^https:\/\/\S+$/.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith("/") || v.includes("\\") || v.split("/").includes("..")) refuse(where, `${what} "${v}" is neither a path beside the page nor an https URL`);
  return v;
}

function parseItem(x: unknown, where: string): DeskItem {
  if (!isObj(x)) return refuse(where, "an item is not an object");
  const id = text(x["id"], where, "the item's id");
  if (!isRepId(id)) refuse(where, `"${id}" is not an item id`);
  const at = `${where}, item ${id}`;
  const fields: Record<string, string> = {};
  if (x["fields"] !== undefined) {
    if (!isObj(x["fields"])) refuse(at, "fields is not a map of name to text");
    for (const [k, v] of Object.entries(x["fields"] as Record<string, unknown>)) {
      if (!isRepId(k)) refuse(at, `"${k}" is not a field name`);
      if (typeof v !== "string") refuse(at, `field ${k} is not text`);
      fields[k] = (v as string).trim();
    }
  }
  const editable = x["editable"] === undefined ? [] : texts(x["editable"], at, "editable");
  for (const k of editable) if (!isRepId(k)) refuse(at, `"${k}" is not a field name`);
  const lines = x["lines"] === undefined ? [] : texts(x["lines"], at, "lines");
  const facts = x["facts"] === undefined ? [] : texts(x["facts"], at, "facts");
  return {
    id,
    title: text(x["title"], at, "the title"),
    ...(lines.length > 0 ? { lines } : {}),
    ...(editable.length > 0 ? { editable } : {}),
    ...(Object.keys(fields).length > 0 ? { fields } : {}),
    ...(x["video"] !== undefined ? { video: media(x["video"], at, "video") } : {}),
    ...(x["image"] !== undefined ? { image: media(x["image"], at, "image") } : {}),
    ...(facts.length > 0 ? { facts } : {}),
  };
}

function parseStack(x: unknown, n: number): DeskStack {
  if (!isObj(x)) return refuse(`stack ${n}`, "a stack is not an object");
  const id = text(x["id"], `stack ${n}`, "the stack's id");
  if (!isRepId(id)) refuse(`stack ${n}`, `"${id}" is not a stack id`);
  const where = `stack ${id}`;
  const stage = text(x["stage"], where, "the stage");
  if (!(VERDICT_STAGES as readonly string[]).includes(stage)) refuse(where, `the stage is one of ${VERDICT_STAGES.join(", ")}, not "${stage}"`);
  if (!Array.isArray(x["verbs"]) || x["verbs"].length < 1 || x["verbs"].length > DESK_KEYS.length) refuse(where, "a stack has one to three verbs");
  const verbs = (x["verbs"] as unknown[]).map((v): DeskVerb => {
    if (!isObj(v)) return refuse(where, "a verb is not an object");
    const word = text(v["word"], where, "a verb's word");
    if (!(VERDICTS as readonly string[]).includes(word)) refuse(where, `a verdict is one of ${VERDICTS.join(", ")}, not "${word}"`);
    const key = text(v["key"], where, `the key of ${word}`);
    if (!(DESK_KEYS as readonly string[]).includes(key)) refuse(where, `the key of ${word} is 1, 2 or 3, not "${key}"`);
    return { word: word as VerdictWord, label: text(v["label"], where, `the label of ${word}`), key: key as DeskKey };
  });
  if (new Set(verbs.map((v) => v.key)).size !== verbs.length) refuse(where, "two verbs share a key");
  if (new Set(verbs.map((v) => v.word)).size !== verbs.length) refuse(where, "two verbs share a word");
  const pick = x["pick"];
  if (pick !== undefined && pick !== "one" && pick !== "many") refuse(where, `pick is "one" or "many"`);
  const cap = x["cap"];
  if (cap !== undefined && (typeof cap !== "number" || !Number.isInteger(cap) || cap < 1)) refuse(where, "cap is a whole number of one or more");
  if (!Array.isArray(x["items"])) refuse(where, "items is not a list");
  return {
    id,
    title: text(x["title"], where, "the title"),
    stage: stage as VerdictStage,
    ...(pick !== undefined ? { pick: pick as "one" | "many" } : {}),
    ...(cap !== undefined ? { cap: cap as number } : {}),
    verbs,
    items: (x["items"] as unknown[]).map((it) => parseItem(it, where)),
    ...(x["empty"] !== undefined ? { empty: text(x["empty"], where, "the empty line") } : {}),
  };
}

/** desk.json, checked. Two cards that would share a verdict doc (`<item>--<stage>`) are refused: one would
 *  silently wear the other's verdict. */
export function parseDesk(raw: unknown): Desk {
  if (!isObj(raw)) return refuse("the top", "it is not an object");
  if (!Array.isArray(raw["stacks"])) refuse("the top", "stacks is not a list");
  const stacks = (raw["stacks"] as unknown[]).map((s, i) => parseStack(s, i + 1));
  const seen = new Set<string>();
  for (const s of stacks) {
    if (seen.has(`stack ${s.id}`)) refuse(`stack ${s.id}`, "two stacks share this id");
    seen.add(`stack ${s.id}`);
    for (const it of s.items) {
      const doc = `${it.id}--${s.stage}`;
      if (seen.has(doc)) refuse(`stack ${s.id}`, `item ${it.id} already has a ${s.stage} card`);
      seen.add(doc);
    }
  }
  return { title: text(raw["title"], "the top", "the title"), stacks };
}

function card(s: DeskStack, it: DeskItem): string {
  const verbs = s.verbs
    .map((v) => `<button type="button" data-word="${v.word}" data-key="${v.key}" data-tone="${TONE[v.word]}" data-past="${PAST[v.word]}" aria-pressed="false" aria-keyshortcuts="${v.key}"><kbd>${v.key}</kbd>${esc(v.label)}</button>`)
    .join("");
  const clip =
    it.video !== undefined
      // Never muted: half of what the owner judges here is sound (the first desk shipped its sound proof muted).
      ? `<div class="clip"><video controls loop playsinline preload="metadata" src="${esc(it.video)}"${it.image !== undefined ? ` poster="${esc(it.image)}"` : ""} aria-label="${esc(it.title)}"></video></div>`
      : it.image !== undefined
        ? `<div class="clip"><img src="${esc(it.image)}" alt="${esc(it.title)}" loading="lazy"></div>`
        : "";
  const names = [...Object.keys(it.fields ?? {}), ...(it.editable ?? []).filter((k) => it.fields?.[k] === undefined)];
  const fields = names
    .map((k) => {
      const v = esc(it.fields?.[k] ?? "");
      const edit = (it.editable ?? []).includes(k) ? ` contenteditable="plaintext-only" role="textbox" aria-label="${esc(k)}" spellcheck="false"` : "";
      return `<div class="field"><span class="fname">${esc(k)}</span><p data-field="${esc(k)}" data-orig="${v}"${edit}>${v}</p></div>`;
    })
    .join("");
  return [
    `<article class="card" tabindex="-1" data-doc="${esc(it.id)}--${s.stage}" aria-label="${esc(it.title)}">`,
    `<div class="verbs" role="group" aria-label="Verdict">${verbs}<span class="saved" role="status"></span></div>`,
    clip,
    `<h3>${esc(it.title)}</h3>`,
    ...(it.lines ?? []).map((l) => `<p class="line">${esc(l)}</p>`),
    fields,
    it.facts !== undefined ? `<ul class="facts">${it.facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : "",
    `<input class="note" type="text" aria-label="Note" placeholder="note" autocomplete="off" aria-keyshortcuts="e">`,
    `</article>`,
  ]
    .filter((x) => x !== "")
    .join("\n");
}

function stack(s: DeskStack): string {
  const capWord = s.cap === undefined ? undefined : (s.verbs.find((v) => v.word === "keep") ?? s.verbs[0]!).word;
  const attrs = [`data-stack="${esc(s.id)}"`, `data-stage="${s.stage}"`, `data-first="${s.verbs[0]!.word}"`, ...(s.pick !== undefined ? [`data-pick="${s.pick}"`] : []), ...(s.cap !== undefined ? [`data-cap="${s.cap}"`, `data-capword="${capWord}"`] : [])];
  return [
    `<section class="stack" ${attrs.join(" ")} aria-labelledby="stack-${esc(s.id)}">`,
    `<header><h2 id="stack-${esc(s.id)}">${esc(s.title)}</h2><span class="tally" role="status"></span></header>`,
    s.items.length === 0 ? (s.empty !== undefined ? `<p class="empty">${esc(s.empty)}</p>` : "") : `<div class="cards">\n${s.items.map((it) => card(s, it)).join("\n")}\n</div>`,
    `</section>`,
  ]
    .filter((x) => x !== "")
    .join("\n");
}

/** The keymap: a key and a verb, nothing else (the repo's `Keycaps` exemption - a keymap is a table). */
const KEYMAP: readonly (readonly [readonly string[], string])[] = [
  [["j", "↓"], "next"],
  [["k", "↑"], "previous"],
  [["1", "2", "3"], "verdict"],
  [["e"], "note"],
  [["space"], "play"],
];

const here = path.dirname(fileURLToPath(import.meta.url));

/** The page for a checked desk. Pure but for reading its own css and script. */
export async function renderDesk(desk: Desk): Promise<string> {
  const css = await readFile(path.join(here, "desk", "page.css"), "utf8");
  const js = await readFile(path.join(here, "desk", "page.js"), "utf8");
  if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw new RepError("the desk's own script or css holds a closing tag and cannot be inlined.");
  const keys = KEYMAP.map(([caps, verb]) => `<tr><th scope="row">${caps.map((c) => `<kbd>${c}</kbd>`).join("")}</th><td>${verb}</td></tr>`).join("");
  return [
    `<!doctype html>`,
    `<html lang="en">`,
    `<head>`,
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${esc(desk.title)}</title>`,
    `<style>\n${css}</style>`,
    `</head>`,
    `<body>`,
    `<header class="top">`,
    `<div><h1>${esc(desk.title)}</h1>`,
    `<div class="store"><span id="store" role="status"></span><button type="button" id="copy" hidden>Copy verdicts</button><textarea id="dump" hidden readonly aria-label="Verdicts"></textarea></div></div>`,
    `<table class="keys" aria-label="Keys"><tbody>${keys}</tbody></table>`,
    `</header>`,
    `<main>`,
    ...desk.stacks.map(stack),
    `</main>`,
    `<script>\n${js}</script>`,
    `</body>`,
    `</html>`,
    ``,
  ].join("\n");
}

/** `desk/desk.json` drawn as `desk/reel.html`; returns the page's path. */
export async function buildDesk(): Promise<string> {
  const from = path.join(deskDir(), "desk.json");
  let raw: unknown;
  try {
    raw = JSON.parse((await readFile(from, "utf8")).replace(/^﻿/, ""));
  } catch (e) {
    throw new RepError((e as NodeJS.ErrnoException).code === "ENOENT" ? `there is no ${from} to draw.` : `${from} is not JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const html = await renderDesk(parseDesk(raw));
  await mkdir(deskDir(), { recursive: true });
  await writeFile(deskFile(), html);
  return deskFile();
}
