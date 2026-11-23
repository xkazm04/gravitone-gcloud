import "server-only";

import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { errorMessage } from "@gt/domain/errors";
import type { LibraryItemInput } from "@gt/domain/libraryItem";

import { readState } from "../../producers/reel/folder.ts";
import { filmStageOf, type FilmStage } from "../../reel/film.ts";
import { RECIPE_DOC } from "../../reel/recipe.ts";
import { reelFreedBytes } from "../../reel/rejectPlan.ts";
import { mastersGone } from "../../reel/retention.ts";
import { listReelSlugs, readVerdicts, reelDir } from "../../reel/store.ts";
import { FILM_DIR } from "../../reel/types.ts";
import { isoOf, type Feed, type FeedItem, type FeedRead } from "./types.ts";

// THE ARCHIVED REELS, AS LIBRARY ITEMS (the owner's ruling of 2026-11-22: "archived reels appear in /library with
// recipe + poster"). A reel is archived once the retention sweep (lib/reel/archive.ts) has taken both of its
// masters: the film can no longer be played, and what is left of it is its record - the poster and the recipe.
// One `video` item per reel, format `reel`: its media is the poster (an image is its own cover, so the tile shows
// it), and its detail's text is RECIPE.md, the recipe written for a person (`gravitone.reel-recipe/1` beside it is
// the machine's). A reel whose masters are still on disk is the /reels screen's, not the Library's.
//
// A REJECTED reel (lib/reel/reject.ts: the canvas's Reject, /reels' drop) is shelved too, whatever it had: it is a
// rejected path whose prompts are its record. Its item is `rejected`, its text RECIPE.md, and it has no media (the
// reject took the poster with the films), so the tile draws the item with nothing to show.
//
// Read through the reel store's own readers; nothing here writes a reel folder. The sync's prune keeps an item only
// while this feed lists it: a reel folder deleted by hand leaves the Library on the next sync.

const STATE: Partial<Record<FilmStage, LibraryItemInput["state"]>> = { released: "ratified", dropped: "rejected" };

export const reelItemId = (slug: string): string => `video:reel:${slug}`;

const isFile = (abs: string): Promise<boolean> => stat(abs).then((s) => s.isFile(), () => false);

async function shelveReel(slug: string, fixture: boolean): Promise<FeedItem | { readonly skip: string } | undefined> {
  const dir = reelDir(slug);
  const state = await readState(dir);
  const film = state.film;
  const verdicts = await readVerdicts(dir);
  const rejected = state.rejected !== undefined || (verdicts.stops.film?.verdict === "drop" && (film?.archived ?? []).some((a) => a.rule === "rejected"));
  if (!rejected && (film === undefined || !mastersGone(film, new Set()))) return undefined;
  const stage = filmStageOf(state, verdicts);
  const recipe = await readFile(path.join(dir, RECIPE_DOC), "utf8").catch(() => undefined /* drop: no recipe is the skip reason below */);
  if (recipe === undefined) return { skip: `${RECIPE_DOC} is not there: the sweep writes it before it deletes, so this reel was archived by another hand` };
  const poster = path.join(dir, FILM_DIR, film?.thumbs?.poster ?? "poster.jpg");
  const last = [...(film?.archived ?? []), ...(state.rejected?.archived ?? [])].at(-1)?.at ?? state.rejected?.at;
  const at = isoOf(last) ?? isoOf(film?.renders.desktop?.renderedAt);
  const gb = reelFreedBytes(state) / 1e9;
  const item: LibraryItemInput = {
    kind: "video",
    id: reelItemId(slug),
    title: state.idea.title,
    state: rejected ? "rejected" : (STATE[stage] ?? "unjudged"),
    collections: [],
    origin: "reel",
    rights: { use: "publishable" },
    source: fixture ? "fixture" : "real",
    lineage: [],
    vocabulary: { format: "reel", captions: "none" },
    ...(at === undefined ? {} : { at }),
  };
  return {
    item,
    meta: `${rejected ? "rejected" : stage} · ${gb.toFixed(2)} GB ${rejected ? "freed" : "archived"}`,
    extras: { prompt: recipe, run: { id: slug, stage } },
    ...((await isFile(poster)) ? { file: { abs: poster, mime: "image/jpeg" } } : {}),
  };
}

export const reelFeed: Feed = {
  id: "reels",
  async read(ctx): Promise<FeedRead> {
    const items: FeedItem[] = [];
    const skipped: { id: string; reason: string }[] = [];
    const held: string[] = [];
    for (const slug of await listReelSlugs()) {
      try {
        const r = await shelveReel(slug, ctx.universe === "fixture");
        if (r === undefined) continue;
        if ("skip" in r) skipped.push({ id: slug, reason: r.skip });
        else items.push(r);
      } catch (e) {
        // Held, not pruned: a reel.json that could not be read this time has not stopped being archived.
        skipped.push({ id: slug, reason: errorMessage(e) });
        held.push(reelItemId(slug));
      }
    }
    return { items, skipped, ...(held.length === 0 ? {} : { held }) };
  },
};
