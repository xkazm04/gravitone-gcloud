// A MENU STYLESHEET, DRAWN AND MEASURED (spark game-engine WP-B3): the eight pages of @gt/domain/gameShell on a TV, a desktop and a
// phone, at the player's normal and largest text, drawn by the real player with this game's pictures, HUD and story. What no
// parser sees is read off the pixels: an item no arrow comes to, a press that lands on something else, a name cut short or
// lost on its picture. An agent runs it before it proposes a menu (.claude/skills/game-agent). $0: no vendor, no model, no network.
//
//   node pipeline/game-shell.mts <slug> (--css <file> | --id <shell | plain>) [--out <dir>] [--page a,b] [--device a,b] [--at <n>] [--json]
//   node pipeline/game-shell.mts <slug> --prove     the instrument against one planted fault per kind of finding
//
// The store: GAMES_STORE_DIR, else <cwd>/foundry-out/games. The pictures: the blobs beside the kernel store file
// (GRAVITONE_STORE_PATH, else <out>/gravitone.sqlite), which is NOT opened. Nothing is written but --out.
//
// Exit 0 clean, 1 findings (or the stylesheet is refused at the door), 2 could not run.
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { z } from "zod";

import { FLOOR, grouped, lineOf, viewName, type Found } from "../lib/games/shellCheck.ts";
import { parseJsonAt } from "../packages/domain/src/door.ts";
import { AppError, errorMessage } from "../packages/domain/src/errors.ts";
import type { Game } from "../packages/domain/src/game.ts";
import { parseGame } from "../packages/domain/src/game.schema.ts";
import { SHELL_PAGES, type ShellPage } from "../packages/domain/src/gameShell.ts";
import { checkShellCss } from "../packages/domain/src/gameShell.css.ts";
import { storeLocation } from "../packages/kernel/src/process.ts";
import { DEVICES, fontsOf, stageFor, type Device, type Stage } from "./game-shell/browser.mts";
import { writePictures } from "./game-shell/contact.mts";
import type { Setup } from "./game-shell/harness.tsx";
import { measurePage, type Measured } from "./game-shell/measure.mts";
import { PLANTS } from "./game-shell/plants.mts";

const USAGE = "usage: node pipeline/game-shell.mts <slug> (--css <file> | --id <shell | plain> | --prove) [--out <dir>] [--page a,b] [--device a,b] [--at <n>] [--json]";
const SIZES = [1, 1.5] as const;

type Args = { slug: string; css?: string; id?: string; out?: string; pages: readonly ShellPage[]; devices: readonly Device[]; at: number; json: boolean; prove: boolean };
const some = <T extends string>(all: readonly T[], said: string | undefined): readonly T[] | undefined => {
  const named = said?.split(",") ?? [];
  const got = all.filter((x) => named.includes(x));
  return got.length === 0 || got.length !== named.length ? undefined : got;
};
function args(argv: readonly string[]): Args | undefined {
  const a: Args = { slug: "", pages: SHELL_PAGES, devices: Object.keys(DEVICES).filter((d): d is Device => d in DEVICES), at: 0, json: false, prove: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i] ?? "";
    if (flag === "--json") a.json = true;
    else if (flag === "--prove") a.prove = true;
    else if (!flag.startsWith("--")) {
      if (a.slug !== "") return undefined;
      a.slug = flag;
    } else {
      const v = argv[++i];
      if (v === undefined) return undefined;
      if (flag === "--css") a.css = v;
      else if (flag === "--id") a.id = v;
      else if (flag === "--out") a.out = v;
      // The item the pictures show in hand, counted from 0: a menu is judged steered, not only as it opens.
      else if (flag === "--at" && /^\d{1,3}$/.test(v)) a.at = Number(v);
      else if (flag === "--page" || flag === "--device") {
        const pages = flag === "--page" ? some(SHELL_PAGES, v) : a.pages;
        const devices = flag === "--device" ? some(a.devices, v) : a.devices;
        if (pages === undefined || devices === undefined) return undefined;
        a.pages = pages;
        a.devices = devices;
      } else return undefined;
    }
  }
  const asked = [a.css, a.id, a.prove ? "" : undefined].filter((x) => x !== undefined).length;
  return /^[a-z0-9][a-z0-9-]*$/.test(a.slug) && asked === 1 ? a : undefined;
}

const outRoot = process.env["NEXT_PUBLIC_GRAVITONE_DATA"] === "fixtures" ? "fixtures-out" : "foundry-out";
async function gameOf(slug: string): Promise<Game> {
  const named = process.env["GAMES_STORE_DIR"]?.trim();
  const root = named ? path.resolve(named) : path.join(process.cwd(), outRoot, "games");
  const raw = parseJsonAt(`${slug}/game.json`, z.unknown(), await readFile(path.join(root, slug, "game.json"), "utf8"));
  const g = raw.ok ? parseGame(raw.value) : raw;
  if (!g.ok) throw g.error;
  return g.value;
}

async function sheetOf(a: Args, g: Game): Promise<{ readonly name: string; readonly css?: string }> {
  if (a.css !== undefined) return { name: path.basename(a.css), css: await readFile(a.css, "utf8") };
  if (a.id === "plain") return { name: "plain" };
  const held = g.look?.shell ?? [];
  const s = held.find((x) => x.id === a.id);
  if (s === undefined) throw new Error(`${g.slug} holds no menus \`${a.id}\`; it holds ${["plain", ...held.map((x) => x.id)].join(", ")}`);
  return { name: `${s.id} ${s.name}`, css: s.css };
}

/** A browser that stops answering is a check that could not run, never one that waits for ever. */
const PAGE_MS = 300_000;
async function answered<T>(what: string, work: Promise<T>): Promise<T> {
  let late: NodeJS.Timeout | undefined;
  const stop = new Promise<never>((_, fail) => {
    late = setTimeout(() => fail(new AppError("unavailable", `the browser did not answer for ${PAGE_MS / 1000} s on ${what}`)), PAGE_MS);
  });
  try {
    return await Promise.race([work, stop]);
  } finally {
    clearTimeout(late);
  }
}

async function drawn(stage: Stage, base: Omit<Setup, "device" | "size">, a: Args): Promise<readonly Measured[]> {
  const columns = a.devices.flatMap((device) => SIZES.map((size) => ({ device, size })));
  const all = await Promise.all(
    columns.map(async (c) => {
      const page = await stage.page(c.device);
      const mine: Measured[] = [];
      for (const p of a.pages) mine.push(await answered(viewName({ page: p, ...c }), measurePage(page, { ...base, ...c }, p, a.at)));
      await page.context().close();
      return mine;
    }),
  );
  return all.flat();
}

/** Each planted fault comes back as itself and nothing else, where the same page without it is clean. */
async function proved(stage: Stage, base: Omit<Setup, "device" | "size">): Promise<boolean> {
  const rows = await Promise.all(
    PLANTS.map(async (p) => {
      const door = checkShellCss(p.css);
      if (!door.ok) throw new AppError(door.error.code, `the plant for ${p.kind} is refused at the door: ${door.error.message}`, { cause: door.error });
      const page = await stage.page(p.device);
      const without = await measurePage(page, { ...base, device: p.device, size: 1 }, p.page);
      const m = await measurePage(page, { ...base, device: p.device, size: 1, sheet: p.css, ...(p.unguarded === undefined ? {} : { unguarded: true }) }, p.page);
      await page.context().close();
      const kinds = [...new Set(m.findings.map((f) => f.kind))];
      const right = without.findings.length === 0 && kinds.length === 1 && kinds[0] === p.kind;
      console.log(`${right ? "ok " : "NOT"} ${p.kind.padEnd(9)} ${p.page} ${p.device}: ${without.findings.length} without it; with it ${grouped(m.findings).map((f) => `${f.kind} (${f.element}: ${f.say})`).join(" + ") || "nothing"}`);
      return right;
    }),
  );
  return rows.every((r) => r);
}

async function main(a: Args): Promise<number> {
  const game = await gameOf(a.slug);
  const look = game.look;
  const hud = look?.hud?.find((h) => h.id === look.pickedHud) ?? look?.hud?.[0];
  const fonts = fontsOf(hud);
  const location = storeLocation(outRoot);
  const blobs = location === ":memory:" ? path.resolve(outRoot, "blobs") : path.join(path.dirname(location), "blobs");
  const sheet = a.prove ? { name: "the instrument" } : await sheetOf(a, game);
  if ("css" in sheet && sheet.css !== undefined) {
    const door = checkShellCss(sheet.css);
    if (!door.ok) {
      console.log(`${sheet.name}: refused at the door: ${door.error.message}`);
      return 1;
    }
  }
  const stage = await stageFor(blobs, fonts);
  try {
    const base = { game, ...(hud === undefined ? {} : { hud }), ...("css" in sheet && sheet.css !== undefined ? { sheet: sheet.css } : {}) };
    const wears = `HUD ${hud === undefined ? "none, the engine's own colours" : `${hud.id} ${hud.name}`}${fonts.missing.length === 0 ? "" : `; NOT in its own faces: ${fonts.missing.join(", ")} is in no build here, so type was measured in a fallback`}`;
    if (a.prove) return (await proved(stage, base)) ? 0 : 1;
    const all = await drawn(stage, base, a);
    const found: readonly Found[] = grouped(all.flatMap((m) => m.findings));
    const out = path.resolve(a.out ?? path.join(os.tmpdir(), `game-shell-${a.slug}`));
    const contact = await writePictures(out, all, a.devices.flatMap((device) => SIZES.map((size) => ({ device, size }))), a.pages);
    if (a.json) console.log(JSON.stringify({ sheet: sheet.name, hud: hud?.id, missingFaces: fonts.missing, missingPictures: stage.lost.size, floor: FLOOR, findings: found, contact }, null, 2));
    else {
      console.log(`${sheet.name} on ${game.title}: ${all.length} pages, ${all.reduce((s, m) => s + m.items, 0)} items in hand, ${found.length} findings`);
      console.log(wears);
      if (stage.lost.size > 0) console.log(`${stage.lost.size} pictures have no bytes in ${blobs}: words over them were measured on the bare ground`);
      for (const f of found) console.log(lineOf(f));
      console.log(`look at ${contact}`);
    }
    return found.length === 0 ? 0 : 1;
  } finally {
    await stage.close();
  }
}

const a = args(process.argv.slice(2));
if (a === undefined) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    process.exitCode = await main(a);
  } catch (e) {
    console.error(`could not run: ${errorMessage(e)}`);
    process.exitCode = 2;
  }
}
