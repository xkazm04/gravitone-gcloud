// ONE PAGE OF A MENU, MEASURED (spark game-engine WP-B3): every item brought to hand in turn, and what a player needs of it read
// off the glass. lib/games/shellCheck.ts holds the floors and does the sums; ./harness.tsx answers for the browser.
import type { Page } from "playwright";

import { apart, coverage, either, FLOOR, readInk, type Finding, type Glyph, type Pixels, type Rect, type View } from "../../lib/games/shellCheck.ts";
import type { ShellPage } from "../../packages/domain/src/gameShell.ts";
import { DEVICES, glass, shoot, type Device, type Shot } from "./browser.mts";
import type { Fill, PageFacts, Setup, Whose } from "./harness.tsx";
import type { Hit, Words } from "./dom.ts";

export type Measured = { readonly view: View; readonly items: number; readonly findings: readonly Finding[]; readonly shot: Buffer; readonly worst: readonly { readonly finding: Finding; readonly shot: Buffer }[] };
type Say = (kind: Finding["kind"], element: string, say: string, value: number, worse: Finding["worse"], box?: Rect) => Promise<void>;

const ARROWS = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"] as const;
const n = (v: number): string => (Math.round(v * 10) / 10).toString();
const quoted = (part: string, text: string): string => `${part} "${text.length > 34 ? `${text.slice(0, 33)}…` : text}"`;

export async function measurePage(page: Page, setup: Setup, which: ShellPage, at = 0): Promise<Measured> {
  const d: Device = setup.device;
  const view: View = { page: which, device: d, size: setup.size };
  const facts = await page.evaluate(([s, p]) => window.gtShell.open(s, p), [setup, which] as const);
  if (at > 0) await page.evaluate((x) => window.gtShell.hold(x), Math.min(at, facts.items.length - 1));
  const shot = await glass(page, d);
  if (at > 0) await page.evaluate(() => window.gtShell.hold(0));
  const findings: Finding[] = [];
  const worst = new Map<string, { finding: Finding; shot: Buffer }>();
  // A finding is photographed the first time its kind is met on a part, with the item it was met on still in hand.
  const say: Say = async (kind, element, words, value, worse, box) => {
    const f: Finding = { ...view, kind, element, say: words, value, worse, ...(box === undefined ? {} : { box }) };
    findings.push(f);
    const id = `${kind} ${element.split(" ")[0]}`;
    if (!worst.has(id)) worst.set(id, { finding: f, shot: await glass(page, d) });
  };

  await atRest(page, say);
  await read(page, d, await page.evaluate(() => window.gtShell.aside("cues")), say, "cues");
  // A slot's or a passage's name may wait until it is in hand; an entry of a menu is chosen by its name.
  if (which === "title" || which === "menu") await read(page, d, await page.evaluate(() => window.gtShell.aside("rest")), say, "rest");
  for (let i = 0; i < facts.items.length; i += 1) {
    await page.evaluate((x) => window.gtShell.hold(x), i);
    const now = await page.evaluate(() => window.gtShell.inHand());
    await pressed(d, quoted(".press", now.name), now.press, say);
    // What moved while it was photographed was not where it was looked for: said of nothing, and read again.
    for (let tries = 0, at = now; tries < 3; tries += 1) {
      const heard: Parameters<Say>[] = [];
      await read(page, d, at.words, async (...x) => void heard.push(x));
      const after = await page.evaluate(() => window.gtShell.inHand());
      const still = after.words.every((w, k) => Math.abs(w.box.left - (at.words[k]?.box.left ?? 0)) + Math.abs(w.box.top - (at.words[k]?.box.top ?? 0)) < 1);
      at = after;
      if (!still && tries < 2) continue;
      for (const x of heard) await say(...x);
      break;
    }
  }
  if (facts.back) {
    const b = await page.evaluate(() => window.gtShell.back());
    if (b === undefined) await say("back", ".cues", "no way back is drawn", 0, "less");
    else await wayBack(d, b, say);
  }
  await reached(page, facts, say);
  await toldApart(page, d, facts, say);
  for (const s of await page.evaluate(() => window.gtShell.sideways())) await say("sideways", s.element, s.items ? `scrolls ${n(s.by)} px past its nearest item` : `scrolls ${n(s.by)} px sideways and holds no item`, s.by, "more");
  return { view, items: facts.items.length, findings, shot, worst: [...worst.values()] };
}

/** With motion off, nothing is still moving once the page has come to rest. */
async function atRest(page: Page, say: Say): Promise<void> {
  const moving = await page.evaluate(() => window.gtShell.moving());
  if (moving.length > 0) await say("motion", moving[0] ?? "", `${moving.length} still moving with motion off`, moving.length, "more");
}

const shortOf = (r: Rect): number => Math.min(r.width, r.height);

/** A phone's floor is a finger; elsewhere the pointer only has to find it. */
async function pressed(d: Device, element: string, p: Hit, say: Say): Promise<void> {
  const { width, height } = DEVICES[d];
  const [x, y] = [p.box.left + p.box.width / 2, p.box.top + p.box.height / 2];
  if (shortOf(p.box) < 1) return say("touch", element, `${n(p.box.width)} x ${n(p.box.height)} px`, shortOf(p.box), "less", p.box);
  if (x < 0 || y < 0 || x > width || y > height || shortOf(p.seen) < 1) return say("glass", element, `its centre is at ${n(x)}, ${n(y)} of ${width} x ${height}, ${n(p.seen.width)} x ${n(p.seen.height)} px of it in sight`, Math.min(p.seen.width, p.seen.height), "less", p.box);
  if (d === "phone" && shortOf(p.seen) < FLOOR.touch - 0.5) await say("touch", element, `${n(p.seen.width)} x ${n(p.seen.height)} px to press, floor ${FLOOR.touch}`, shortOf(p.seen), "less", p.box);
  if (p.under !== undefined) await say("covered", element, `a press at its centre (${n(x)}, ${n(y)}) lands on ${p.under}`, 0, "less", p.box);
}

async function wayBack(d: Device, b: Hit, say: Say): Promise<void> {
  const found: string[] = [];
  const keep: Say = async (_k, _e, words) => void found.push(words);
  await pressed(d, ".cues", b, keep);
  if (found[0] !== undefined) await say("back", ".cues button", found[0], shortOf(b.seen), "less", b.box);
}

/** From the first item, every one with the four arrows. The arrow that last led on is tried first: most menus run one way. */
async function reached(page: Page, facts: PageFacts, say: Say): Promise<void> {
  const met = new Set([0]);
  const open = [0];
  let keys: readonly (typeof ARROWS)[number][] = ARROWS;
  for (let from = open.shift(); from !== undefined && met.size < facts.items.length; from = open.shift()) {
    let at = -1;
    for (const key of keys) {
      if (at !== from) await page.evaluate((x) => window.gtShell.hold(x), from);
      await page.keyboard.press(key);
      at = await page.evaluate(() => window.gtShell.afterKey());
      if (at < 0 || met.has(at)) continue;
      met.add(at);
      open.push(at);
      keys = [key, ...ARROWS.filter((k) => k !== key)];
      if (met.size === facts.items.length) break;
    }
  }
  const never = facts.items.filter((_, i) => !met.has(i));
  if (never.length > 0) await say("reach", quoted(".press", never[0]?.name ?? ""), `${met.size} of ${facts.items.length} items reached with the arrows`, met.size, "less");
}

/* ── words ───────────────────────────────────────────────────────────────── */

const KEYS = [
  { fill: "#ff00ff", rgb: [255, 0, 255] },
  { fill: "#00ff00", rgb: [0, 255, 0] },
] as const satisfies readonly { readonly fill: Fill; readonly rgb: readonly [number, number, number] }[];
const around = (rs: readonly Rect[]): Rect => {
  const [left, top] = [Math.min(...rs.map((r) => r.left)), Math.min(...rs.map((r) => r.top))];
  return { left, top, width: Math.max(...rs.map((r) => r.left + r.width)) - left, height: Math.max(...rs.map((r) => r.top + r.height)) - top };
};
const padded = (r: Rect, by: number): Rect => ({ left: r.left - by, top: r.top - by, width: r.width + 2 * by, height: r.height + 2 * by });

async function read(page: Page, d: Device, words: readonly Words[], say: Say, whose: Whose = "measured"): Promise<void> {
  const { width, height } = DEVICES[d];
  const seen: Words[] = [];
  for (const w of words) {
    const boxes = w.glyphs.map((g) => g.box).filter((b) => shortOf(b) > 0);
    const whole = boxes.length === 0 ? undefined : around(boxes);
    const off = whole === undefined ? w.text.length : w.glyphs.filter((g) => g.box.left + g.box.width <= 0 || g.box.top + g.box.height <= 0 || g.box.left >= width || g.box.top >= height).length;
    if (whole === undefined || off === w.glyphs.length) await say("unpainted", quoted(w.part, w.text), whole === undefined ? "not drawn" : "off the glass whole", 0, "less", whole);
    else seen.push(w);
  }
  if (seen.length === 0) return;
  // Each run of words is photographed by itself: a heading at the top and a name at the foot are small, and all between them is not.
  const parts = seen.map((w) => padded(around(w.glyphs.map((g) => g.box).filter((b) => shortOf(b) > 0)), 6));
  const shots = async (): Promise<readonly Shot[]> => {
    const out: Shot[] = [];
    for (const p of parts) out.push(await shoot(page, d, p));
    return out;
  };
  const filled = async (how: Fill, of: Whose = whose): Promise<readonly Shot[]> => {
    await page.evaluate(([f, w]) => window.gtShell.fill(f, w), [how, of] as const);
    return shots();
  };
  const drawn = await shots();
  const bare = await filled("none");
  const keyed = await filled(KEYS[0].fill);
  const runs = seen.flatMap((w, i) => {
    const [a, b, k] = [drawn[i], bare[i], keyed[i]];
    if (a === undefined || b === undefined || k === undefined) return [];
    const glyphs: readonly Glyph[] = w.glyphs.map((g) => ({ c: g.c, box: a.place(g.box), ink: g.ink * DEVICES[d].dpr ** 2 }));
    return [{ w, i, a: a.pixels, b: b.pixels, glyphs, cover: coverage(b.pixels, k.pixels, KEYS[0].rgb) }];
  });
  // Ink the first key does not show may stand on a ground of that colour, so the other is asked before anything is said.
  const doubted = runs.some((r) => (readInk(r.a, r.b, r.cover, r.glyphs)?.painted.share ?? 1) < FLOOR.painted);
  const second = doubted ? await filled(KEYS[1].fill) : [];
  await page.evaluate((w) => window.gtShell.fill("drawn", w), whose);
  const others = whose === "measured" && (await page.evaluate(() => window.gtShell.others())) > 0;
  const [without, withThem] = others ? [await filled("none", "others"), await filled(KEYS[0].fill, "others")] : [[], []];
  if (others) await page.evaluate(() => window.gtShell.fill("drawn", "others"));

  for (const r of runs) {
    const element = quoted(r.w.part, r.w.text);
    const whole = around(r.w.glyphs.map((g) => g.box));
    if (r.w.px < FLOOR.type - 0.05) await say("type", element, `${n(r.w.px)} px, floor ${FLOOR.type}`, r.w.px, "less", whole);
    const [k2, o0, o1] = [second[r.i], without[r.i], withThem[r.i]];
    const cover = k2 === undefined ? r.cover : either(r.cover, coverage(r.b, k2.pixels, KEYS[1].rgb));
    const ink = readInk(r.a, r.b, cover, r.glyphs, o0 === undefined || o1 === undefined ? undefined : coverage(o0.pixels, o1.pixels, KEYS[0].rgb));
    if (ink === undefined) continue;
    if (ink.written !== undefined && ink.written.share > FLOOR.over) await say("overprint", element, `other words lie over "${ink.written.c}": ${Math.round(ink.written.share * 100)}% of its own ink, at most ${FLOOR.over * 100}%`, ink.written.share, "more", whole);
    if (ink.painted.share < FLOOR.painted) await say("unpainted", element, `${Math.round(ink.painted.share * 100)}% of "${ink.painted.c}" is painted, floor ${FLOOR.painted * 100}%`, ink.painted.share, "less", whole);
    if (ink.contrast !== undefined && ink.contrast.ratio < FLOOR.contrast) await say("contrast", element, `${n(ink.contrast.ratio)}:1 at "${ink.contrast.c}", floor ${FLOOR.contrast}:1`, ink.contrast.ratio, "less", whole);
  }
}

/* ── in hand ─────────────────────────────────────────────────────────────── */

/** An item in hand against the same item out of it, wherever it has gone: two of each sort the page holds. */
async function toldApart(page: Page, d: Device, facts: PageFacts, say: Say): Promise<void> {
  if (facts.items.length < 2) return;
  const sorts = new Map<string, number>();
  for (const [i, item] of facts.items.entries()) {
    const times = sorts.get(item.like) ?? 0;
    sorts.set(item.like, times + 1);
    if (times >= 2) continue;
    const next = i + 1 < facts.items.length ? i + 1 : i - 1;
    let most: number | undefined = 0;
    let box: Rect | undefined;
    let least = 0;
    // What the sheet draws for the whole page may mark the item it lies under, close by; what it draws on the item itself may
    // stand well outside its box, where the page's own drawing would only be in the way.
    for (const look of [{ deco: true, margin: 0.01 }, { deco: false, margin: 0.1 }]) {
      const held = await alone(page, d, i, i, look);
      const loose = await alone(page, d, i, next, look);
      box = held.box;
      least = FLOOR.edge * shortOf(held.box) * DEVICES[d].dpr ** 2;
      const grown = Math.max(Math.abs(held.box.width / Math.max(1, loose.box.width) - 1), Math.abs(held.box.height / Math.max(1, loose.box.height) - 1));
      most = grown > FLOOR.grown || loose.pixels === undefined || held.pixels === undefined ? undefined : Math.max(most, apart(held.pixels, loose.pixels));
      if (most === undefined || most >= least) break;
    }
    await page.evaluate(() => window.gtShell.alone(undefined));
    if (most === undefined || most >= least) continue;
    await page.evaluate((x) => window.gtShell.hold(x), i);
    await say("in-hand", quoted(".item", item.name), `${most} px of it differ at ${FLOOR.apart}:1 from when it is not in hand, floor ${Math.round(least)}`, most, "less", box);
  }
}

async function alone(page: Page, d: Device, i: number, inHand: number, look: { readonly deco: boolean; readonly margin: number }): Promise<{ readonly box: Rect; readonly pixels?: Pixels }> {
  await page.evaluate((x) => window.gtShell.hold(x), inHand);
  const box = await page.evaluate(([x, deco]) => window.gtShell.alone(x, deco), [i, look.deco] as const);
  if (box === undefined) throw new Error(`item ${i} is gone`);
  const round = padded(box, Math.round(DEVICES[d].width * look.margin));
  const { width, height } = DEVICES[d];
  // Out of hand it may stand off the glass, and then there is no telling it apart from anything.
  if (round.left < 0 || round.top < 0 || round.left + round.width > width || round.top + round.height > height) {
    const seen = Math.max(0, Math.min(width, box.left + box.width) - Math.max(0, box.left)) * Math.max(0, Math.min(height, box.top + box.height) - Math.max(0, box.top));
    if (seen < (box.width * box.height) / 4) return { box };
  }
  return { box, pixels: await framed(page, d, round) };
}

/** A shot with its frame whole even where it runs off the glass, so two shots of one item lie over each other. */
async function framed(page: Page, d: Device, r: Rect): Promise<Pixels> {
  const { dpr } = DEVICES[d];
  const s = await shoot(page, d, r);
  const at = s.place(r);
  const [w, h, dx, dy] = [Math.round(r.width * dpr), Math.round(r.height * dpr), Math.round(-at.left), Math.round(-at.top)];
  const data = new Uint8Array(w * h * 3);
  const there = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [sx, sy] = [x - dx, y - dy];
      if (sx < 0 || sy < 0 || sx >= s.pixels.width || sy >= s.pixels.height) continue;
      there[y * w + x] = 1;
      for (let c = 0; c < 3; c += 1) data[(y * w + x) * 3 + c] = s.pixels.data[(sy * s.pixels.width + sx) * 3 + c] ?? 0;
    }
  }
  return { width: w, height: h, data, there };
}
