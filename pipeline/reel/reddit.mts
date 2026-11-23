// `reel.mts reddit <dir>`: read one finished reel's folder and write <dir>/reddit.md, the pack the operator posts
// by hand (lib/reel/reddit.ts says why by hand). It reads a film (film/publish.json, film/data/table.json, the
// encoded copies) or the CLI's own cuts (<cut>/publish.json, table.json, render/final.mp4). It is regenerated on
// every run: the words to edit are publish.json's, and this file follows them.

import { existsSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { redditPack, type RedditSource, type RedditVideo } from "../../lib/reel/reddit";
import { CUTS, FILM_DIR, FILM_FACES, REEL_FPS, ReelError, type ReelState } from "../../lib/reel/types";

const readJson = async (file: string): Promise<unknown> => (existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : undefined);
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const str = (x: unknown): string => (typeof x === "string" ? x : "");

/** The words publish.json carries, when it is written. */
async function words(file: string): Promise<{ title: string; tags: string[] } | undefined> {
  const raw = await readJson(file);
  if (!isObj(raw) || str(raw["title"]) === "") return undefined;
  return { title: str(raw["title"]), tags: Array.isArray(raw["tags"]) ? raw["tags"].map(str).filter((t) => t !== "") : [] };
}

/** The table's source and unit, read loosely: a film's table carries more than the CLI's door asks for. */
async function sourceOf(file: string): Promise<{ source: RedditSource; unit: string }> {
  const raw = await readJson(file);
  if (!isObj(raw) || !isObj(raw["source"])) throw new ReelError(`${file} holds no source`);
  const s = raw["source"];
  const underlying = Array.isArray(s["underlying"]) ? s["underlying"].map(str).filter((u) => u !== "") : undefined;
  return { source: { name: str(s["name"]), url: str(s["url"]), licence: str(s["licence"]), ...(underlying === undefined ? {} : { underlying }) }, unit: str(raw["unit"]) };
}

const bytesOf = async (file: string): Promise<number | undefined> => (existsSync(file) ? (await stat(file)).size : undefined);

export async function verbReddit(dir: string, state: ReelState): Promise<unknown> {
  const videos: RedditVideo[] = [];
  let publish: Awaited<ReturnType<typeof words>>;
  let table: string;
  let music: boolean;
  if (state.film !== undefined) {
    const film = state.film;
    for (const face of FILM_FACES) {
      const c = film.copies[face];
      if (c === undefined) continue;
      const file = path.posix.join(FILM_DIR, c.file);
      videos.push({ face, file, seconds: c.seconds, bytes: c.bytes, orientation: face === "phone" ? "vertical" : "landscape" });
    }
    publish = await words(path.join(dir, FILM_DIR, "publish.json"));
    table = path.join(dir, FILM_DIR, "data", "table.json");
    music = film.bed !== undefined;
  } else {
    for (const cut of ["short", "long"] as const) {
      if (state.cuts[cut]?.stage !== "cut") continue;
      const render = path.posix.join(cut, "render");
      const file = [path.posix.join(render, "final.mp4"), path.posix.join(render, "strip.mp4")].find((f) => existsSync(path.join(dir, f)));
      if (file === undefined) continue;
      const seconds = (state.cuts[cut]?.frames ?? 0) / REEL_FPS;
      videos.push({ face: cut, file, seconds, bytes: await bytesOf(path.join(dir, file)), orientation: CUTS[cut].height > CUTS[cut].width ? "vertical" : "landscape" });
    }
    publish = (await words(path.join(dir, "long", "publish.json"))) ?? (await words(path.join(dir, "short", "publish.json")));
    table = path.join(dir, "table.json");
    music = state.tracks !== undefined && Object.keys(state.tracks).length > 0;
  }
  const { source, unit } = await sourceOf(table);
  const pack = redditPack({ slug: state.slug, title: publish?.title ?? state.idea.title, unit, tags: publish?.tags ?? [], source, videos, music });
  if (typeof pack === "string") throw new ReelError(pack);
  const out = path.join(dir, "reddit.md");
  await writeFile(out, pack.markdown);
  return { reddit: out, posts: pack.posts, sourceComment: pack.sourceComment };
}
