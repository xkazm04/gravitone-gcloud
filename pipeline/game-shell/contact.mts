// THE CHECK'S PICTURES (spark game-engine WP-B3): every page as it opened, one sheet of all of them, and each kind of finding with
// its place marked. The numbers say what cannot be read; whether it is any good is said by eyes, and these are for them.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp, { type OverlayOptions } from "sharp";

import { viewName, type View } from "../../lib/games/shellCheck.ts";
import { DEVICES, type Device } from "./browser.mts";
import type { Measured } from "./measure.mts";

const CELL = 300;
const GAP = 14;
const HEAD = 40;
const SIDE = 110;
const FOUND = "#ff5a5a";
const svg = (w: number, h: number, body: string): Buffer => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);
const words = (x: number, y: number, text: string, fill = "#e8e8ec"): string => `<text x="${x}" y="${y}" font-family="sans-serif" font-size="19" fill="${fill}">${text}</text>`;
const wide = (d: Device): number => Math.round((CELL * DEVICES[d].width) / DEVICES[d].height);

export async function writePictures(out: string, all: readonly Measured[], columns: readonly { readonly device: Device; readonly size: number }[], pages: readonly string[]): Promise<string> {
  await mkdir(out, { recursive: true });
  const layers: OverlayOptions[] = [];
  let x = SIDE;
  for (const c of columns) {
    layers.push({ input: svg(Math.max(120, wide(c.device)), HEAD, words(0, 26, `${c.device}${c.size === 1 ? "" : ` ×${c.size}`}`)), left: x, top: 0 });
    for (const [row, p] of pages.entries()) {
      const m = all.find((v) => v.view.page === p && v.view.device === c.device && v.view.size === c.size);
      if (m === undefined) continue;
      const top = HEAD + row * (CELL + GAP);
      layers.push({ input: await sharp(m.shot).resize(wide(c.device), CELL, { fit: "fill" }).png().toBuffer(), left: x, top });
      if (m.findings.length > 0) layers.push({ input: svg(wide(c.device), CELL, `<rect x="2" y="2" width="${wide(c.device) - 4}" height="${CELL - 4}" fill="none" stroke="${FOUND}" stroke-width="4"/>`), left: x, top });
    }
    x += wide(c.device) + GAP;
  }
  for (const [row, p] of pages.entries()) layers.push({ input: svg(SIDE, 30, words(8, 20, p)), left: 0, top: HEAD + row * (CELL + GAP) + 8 });
  const sheet = path.join(out, "contact.png");
  await sharp({ create: { width: x, height: HEAD + pages.length * (CELL + GAP), channels: 3, background: "#16171b" } }).composite(layers).png().toFile(sheet);
  for (const m of all) {
    await writeFile(path.join(out, `${viewName(m.view)}.png`), m.shot);
    for (const w of m.worst) await writeFile(path.join(out, foundName(m.view, w.finding.kind, w.finding.element)), await marked(w.shot, m.view, w.finding.box));
  }
  return sheet;
}

export const foundName = (v: View, kind: string, element: string): string => `found-${kind}-${viewName(v)}${(element.split(" ")[0] ?? "").replace(/[^a-z0-9-]/gi, "-")}.png`;

async function marked(shot: Buffer, v: View, box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number } | undefined): Promise<Buffer> {
  if (box === undefined) return shot;
  const d = DEVICES[v.device as Device];
  const k = d.dpr;
  const rect = `<rect x="${(box.left - 4) * k}" y="${(box.top - 4) * k}" width="${(box.width + 8) * k}" height="${(box.height + 8) * k}" fill="none" stroke="${FOUND}" stroke-width="${3 * k}"/>`;
  return sharp(shot).composite([{ input: svg(d.width * k, d.height * k, rect), left: 0, top: 0 }]).png().toBuffer();
}
