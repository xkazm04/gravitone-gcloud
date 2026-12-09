// WHERE THE CHECK'S PAGES COME FROM (spark game-engine WP-B3): one headless browser, an address that exists nowhere, and every
// request answered from this process - the player's bundle, the game's pictures out of the blob folder, the HUD's faces out
// of a build of the app. A request for anything else is refused, so a check never waits on, or tells, a network.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import { chromium, type Browser, type CDPSession, type Page } from "playwright";
import sharp from "sharp";

import { HUD_FONT_FACTS, type HudStyle } from "../../packages/domain/src/gameLook.ts";
import type { Pixels, Rect } from "../../lib/games/shellCheck.ts";
import type {} from "./harness.tsx";

export const ORIGIN = "http://shell.invalid";
export const DEVICES = {
  tv: { width: 1920, height: 1080, dpr: 1 },
  desktop: { width: 1920, height: 1080, dpr: 1 },
  phone: { width: 390, height: 844, dpr: 2 },
} as const;
export type Device = keyof typeof DEVICES;

const repo = fileURLToPath(new URL("../../", import.meta.url));

async function bundled(): Promise<string> {
  const r = await build({ entryPoints: [path.join(repo, "pipeline/game-shell/harness.tsx")], bundle: true, write: false, format: "iife", platform: "browser", target: "chrome120", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, absWorkingDir: repo, logLevel: "silent" });
  const js = r.outputFiles[0]?.text;
  if (js === undefined) throw new Error("the player's bundle came out empty");
  return js;
}

export type Fonts = { readonly css: string; readonly files: ReadonlyMap<string, string>; readonly missing: readonly string[] };
/** The HUD's two faces as a build of this app serves them. They are downloaded by that build and are in no folder of the
 *  repository, so with no build the type falls back, and whoever reads the numbers is told. */
export function fontsOf(hud: HudStyle | undefined, dists: readonly string[] = [".next", ".next-cx"]): Fonts {
  const want = hud === undefined ? [] : [...new Set([hud.fonts.display, hud.fonts.text].map((id) => HUD_FONT_FACTS[id].name))];
  const rules: string[] = [];
  const files = new Map<string, string>();
  const missing: string[] = [];
  for (const name of want) {
    const found = dists.flatMap((d) => [path.join(repo, d, "static"), path.join(repo, d, "dev/static")]).some((dir) => {
      const chunks = path.join(dir, "chunks");
      if (!existsSync(chunks)) return false;
      for (const f of readdirSync(chunks).filter((x) => x.endsWith(".css"))) {
        const mine = (readFileSync(path.join(chunks, f), "utf8").match(/@font-face\s*\{[^}]*\}/g) ?? []).filter((r) => new RegExp(`font-family:\\s*["']?${name}["']?\\s*;`).test(r) && r.includes("url("));
        if (mine.length === 0) continue;
        for (const r of mine) {
          rules.push(
            r.replace(/url\(["']?([^"')]+)["']?\)/g, (_, at: string) => {
              const file = path.basename(at.split("?")[0] ?? at);
              files.set(file, path.join(dir, "media", file));
              return `url("/font/${file}")`;
            }),
          );
        }
        return true;
      }
      return false;
    });
    if (!found) missing.push(name);
  }
  return { css: rules.join("\n"), files, missing };
}

export type Stage = { readonly page: (d: Device) => Promise<Page>; readonly lost: ReadonlySet<string>; readonly close: () => Promise<void> };

const WIDTHS = [320, 640, 1280] as const;

export async function stageFor(blobRoot: string, fonts: Fonts): Promise<Stage> {
  const js = await bundled();
  const html = `<!doctype html><meta charset="utf-8"><style>${fonts.css}</style><style>html,body{margin:0;background:#000}#glass{position:fixed;inset:0}</style><div id="glass"></div><script src="/harness.js"></script>`;
  const lost = new Set<string>();
  const pictures = new Map<string, Promise<Buffer | undefined>>();
  const picture = (sha: string, w: number): Promise<Buffer | undefined> => {
    const id = `${sha} ${w}`;
    const had = pictures.get(id);
    if (had !== undefined) return had;
    const file = path.join(blobRoot, sha.slice(0, 2), sha.slice(2));
    const made = existsSync(file) ? sharp(file).resize({ width: w, withoutEnlargement: true }).webp({ quality: 92 }).toBuffer() : Promise.resolve(undefined);
    pictures.set(id, made);
    return made;
  };
  const browser: Browser = await chromium.launch({ headless: true });
  return {
    lost,
    close: () => browser.close(),
    page: async (d) => {
      const { width, height, dpr } = DEVICES[d];
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, serviceWorkers: "block" });
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) return route.abort();
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
        if (url.pathname === "/harness.js") return route.fulfill({ contentType: "text/javascript", body: js });
        const [, kind, name] = url.pathname.split("/");
        const font = kind === "font" ? fonts.files.get(name ?? "") : undefined;
        if (font !== undefined) return route.fulfill({ contentType: "font/woff2", body: await readFile(font) });
        if (kind === "blob" && /^[0-9a-f]{64}$/.test(name ?? "")) {
          const asked = Number(url.searchParams.get("w") ?? 1920);
          const body = await picture(name ?? "", WIDTHS.find((w) => w >= asked) ?? 1920);
          if (body !== undefined) return route.fulfill({ contentType: "image/webp", body });
          lost.add(name ?? "");
        }
        return route.abort();
      });
      const page = await context.newPage();
      page.on("pageerror", (e) => console.error(`[page ${d}] ${e.message}`));
      await page.goto(ORIGIN);
      return page;
    },
  };
}

/** A part of the glass as pixels, and where in them a css pixel is. */
export type Shot = { readonly pixels: Pixels; readonly place: (r: Rect) => Rect };

const sessions = new WeakMap<Page, Promise<CDPSession>>();
/** Asked of the browser itself: a check takes a few thousand of these, and Playwright's own waits for what is settled already. */
async function photograph(page: Page, scale: number, clip: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): Promise<Buffer> {
  const s = sessions.get(page) ?? page.context().newCDPSession(page);
  sessions.set(page, s);
  const r = await (await s).send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, clip: { ...clip, scale } });
  return Buffer.from(r.data, "base64");
}

/** The whole glass, as a file. */
export const glass = (page: Page, d: Device): Promise<Buffer> => photograph(page, DEVICES[d].dpr, { x: 0, y: 0, width: DEVICES[d].width, height: DEVICES[d].height });

export async function shoot(page: Page, d: Device, part: Rect): Promise<Shot> {
  const { width, height, dpr } = DEVICES[d];
  const [x, y] = [Math.max(0, Math.floor(part.left)), Math.max(0, Math.floor(part.top))];
  const clip = { x, y, width: Math.max(1, Math.min(width, Math.ceil(part.left + part.width)) - x), height: Math.max(1, Math.min(height, Math.ceil(part.top + part.height)) - y) };
  const png = await photograph(page, dpr, clip);
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== clip.width * dpr) throw new Error(`a photograph of ${clip.width} px came out ${info.width} wide at ${dpr} to one`);
  return {
    pixels: { width: info.width, height: info.height, data },
    place: (r) => ({ left: (r.left - x) * dpr, top: (r.top - y) * dpr, width: r.width * dpr, height: r.height * dpr }),
  };
}
