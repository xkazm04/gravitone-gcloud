// WHAT THE BROWSER KNOWS OF A DRAWN MENU (spark game-engine WP-B3): where a thing is on the glass once every clip has had its say,
// what a finger at its centre touches, and where each character of its words stands. Runs in the page (./harness.tsx).
import type { Rect } from "../../lib/games/shellCheck.ts";

export type Hit = { readonly box: Rect; /** The part of it that is on the glass and in no clip. */ readonly seen: Rect; /** What a press at its centre lands on, when that is something else. */ readonly under?: string };
export type Words = { readonly part: ".name" | ".label" | ".value" | ".cues"; readonly text: string; /** Type size on the glass. */ readonly px: number; readonly box: Rect; readonly glyphs: readonly { readonly c: string; readonly box: Rect; readonly ink: number }[] };
export type Sideways = { readonly element: string; readonly by: number; readonly items: boolean };

const plain = (r: DOMRectReadOnly): Rect => ({ left: r.left, top: r.top, width: r.width, height: r.height });
function cross(a: Rect, b: Rect): Rect {
  const [left, top] = [Math.max(a.left, b.left), Math.max(a.top, b.top)];
  return { left, top, width: Math.max(0, Math.min(a.left + a.width, b.left + b.width) - left), height: Math.max(0, Math.min(a.top + a.height, b.top + b.height) - top) };
}
const clips = (s: CSSStyleDeclaration): boolean => s.overflowX !== "visible" || s.overflowY !== "visible";

/** A box clips what it contains: a fixed or absolute child of a static one escapes it. */
export function seenPart(el: Element, glass: Rect): Rect {
  let r = cross(plain(el.getBoundingClientRect()), glass);
  let held = getComputedStyle(el).position;
  for (let up = el.parentElement; up !== null; up = up.parentElement) {
    const s = getComputedStyle(up);
    const holds = held !== "absolute" || s.position !== "static" || s.transform !== "none" || s.containerType !== "normal" || s.filter !== "none";
    if (!holds) continue;
    if (clips(s)) r = cross(r, plain(up.getBoundingClientRect()));
    held = s.position;
  }
  return r;
}

const nameOf = (el: Element): string => (el.className === "" ? el.tagName.toLowerCase() : `.${String(el.className).split(" ")[0]}`);

export function hitOf(el: Element, root: ShadowRoot): Hit {
  const box = plain(el.getBoundingClientRect());
  const seen = seenPart(el, { left: 0, top: 0, width: innerWidth, height: innerHeight });
  const on = root.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  const mine = on !== null && el.contains(on);
  return { box, seen, ...(mine ? {} : { under: on === null ? "nothing" : nameOf(on) }) };
}

/** How much the transforms and zooms over an element scale it, as one number. */
function scaleOf(el: Element): number {
  let by = 1;
  for (let up: Element | null = el; up !== null; up = up.parentElement) {
    const s = getComputedStyle(up);
    const m = new DOMMatrix(s.transform === "none" ? undefined : s.transform);
    const own = s.scale === "none" ? [1] : s.scale.split(" ").map(Number);
    by *= Math.sqrt(Math.abs(m.a * m.d - m.b * m.c) * Math.abs((own[0] ?? 1) * (own[1] ?? own[0] ?? 1)));
  }
  return by * (el instanceof HTMLElement ? (el.currentCSSZoom ?? 1) : 1);
}

const inks = new Map<string, number>();
/** The ink a face gives one character at a size, in css pixels: drawn on a canvas, where nothing cuts it. */
function inkOf(c: string, s: CSSStyleDeclaration, px: number): number {
  const font = `${s.fontStyle} ${s.fontVariantCaps === "small-caps" ? "small-caps " : ""}${s.fontWeight} ${px * devicePixelRatio}px ${s.fontFamily}`;
  const id = `${font} ${c}`;
  const had = inks.get(id);
  if (had !== undefined) return had;
  const side = Math.ceil(px * devicePixelRatio * 2.4) + 4;
  const canvas = new OffscreenCanvas(side, side);
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("the browser gave no canvas to draw a character on");
  ctx.font = font;
  ctx.fillText(c, side * 0.25, side * 0.65);
  const d = ctx.getImageData(0, 0, side, side).data;
  let sum = 0;
  for (let i = 3; i < d.length; i += 4) sum += (d[i] ?? 0) / 255;
  const ink = sum / devicePixelRatio ** 2;
  inks.set(id, ink);
  return ink;
}
const cased = (c: string, how: string): string => (how === "uppercase" ? c.toUpperCase() : how === "lowercase" ? c.toLowerCase() : c);

function wordsOf(el: HTMLElement, part: Words["part"]): Words {
  const s = getComputedStyle(el);
  const px = parseFloat(s.fontSize) * scaleOf(el);
  const glyphs: { c: string; box: Rect; ink: number }[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
    const text = n.textContent ?? "";
    let i = 0;
    for (const ch of text) {
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, (i += ch.length));
      if (ch.trim() === "") continue;
      const c = cased(ch, s.textTransform);
      glyphs.push({ c, box: plain(range.getBoundingClientRect()), ink: inkOf(c, s, px) });
    }
  }
  return { part, text: el.textContent ?? "", px, box: plain(el.getBoundingClientRect()), glyphs };
}

/** The words a menu must paint: the name of what is in hand and a preference's value always, a heading where the sheet shows one. */
export function textsOf(shell: HTMLElement, item: HTMLElement): readonly Words[] {
  const must = [".label", ".value"] as const;
  const out: Words[] = [];
  const head = shell.querySelector<HTMLElement>(".name");
  if (head !== null && head.getClientRects().length > 0 && head.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.push(wordsOf(head, ".name"));
  for (const part of must) {
    const el = item.querySelector<HTMLElement>(part);
    if (el !== null && (el.textContent ?? "") !== "") out.push(wordsOf(el, part));
  }
  return out;
}

/** The buttons' own marks and words, and the names of a menu's entries not in hand: an entry that stands whole on the glass
 *  is read whole, and one a list has scrolled half away is not asked. */
export const ASIDE = { cues: ".cues :is(i, span)", rest: ".item:not([data-in]) .label" } as const;
export function asideOf(shell: HTMLElement, which: keyof typeof ASIDE): readonly Words[] {
  const glass = { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const whole = (el: Element): boolean => {
    const [b, s] = [el.getBoundingClientRect(), seenPart(el, glass)];
    return b.width > 1 && b.height > 1 && s.width >= b.width - 1 && s.height >= b.height - 1;
  };
  // A button that is off the glass is the way back's own finding, not one of its words.
  const inSight = (el: Element): boolean => Math.min(seenPart(el, glass).width, seenPart(el, glass).height) >= 1;
  return [...shell.querySelectorAll<HTMLElement>(ASIDE[which])]
    .filter((e) => (e.textContent ?? "").trim() !== "" && (which === "cues" ? inSight(e.closest("button") ?? e) : whole(e.closest(".press") ?? e)))
    .map((e) => wordsOf(e, which === "cues" ? ".cues" : ".label"));
}

const WORDS = ".name, .count, .mark, .label, .note, .speaker, .text, .chose, .fact, .value, .cues span";
/** Every other word on the page whose box lies over a word that must be read. Laid out, not necessarily seen. */
export function overprinting(shell: HTMLElement): readonly HTMLElement[] {
  const shown = [...shell.querySelectorAll<HTMLElement>(WORDS)].filter((e) => e.getClientRects().length > 0);
  const must = shown.filter((e) => e.matches(".name, .item[data-in] :is(.label, .value)"));
  const lines = (e: HTMLElement): readonly Rect[] => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return [...r.getClientRects()].map(plain);
  };
  const taken = must.map((e) => ({ e, lines: lines(e) }));
  return shown.filter((o) => !must.includes(o) && lines(o).some((l) => taken.some((t) => t.lines.some((m) => { const c = cross(l, m); return c.width > 1 && c.height > 1; }))));
}

/** What scrolls sideways, and by how much it scrolls past its last item. */
export function scrollersOf(shell: HTMLElement): readonly Sideways[] {
  const out: Sideways[] = [];
  for (const el of [shell, ...shell.querySelectorAll<HTMLElement>("*")]) {
    const over = el.scrollWidth - el.clientWidth;
    if (over <= 1 || !["auto", "scroll"].includes(getComputedStyle(el).overflowX)) continue;
    const items = [...el.querySelectorAll(".item")];
    if (items.length === 0) {
      out.push({ element: nameOf(el), by: over, items: false });
      continue;
    }
    const was = el.scrollLeft;
    for (const end of [0, over, -over]) {
      el.scrollTo({ left: end, behavior: "instant" });
      const box = plain(el.getBoundingClientRect());
      if (items.some((i) => cross(plain(i.getBoundingClientRect()), box).width > 1)) continue;
      const away = Math.min(...items.map((i) => i.getBoundingClientRect()).map((r) => Math.max(box.left - r.right, r.left - box.left - box.width)));
      out.push({ element: nameOf(el), by: away, items: true });
    }
    el.scrollTo({ left: was, behavior: "instant" });
  }
  return out;
}
