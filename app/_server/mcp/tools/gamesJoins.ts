import { z } from "zod";

import { ok } from "@gt/domain/errors";
import { joinsOf, noteKey, NOTE_QUOTE_MAX, NOTE_REASON_MAX, NOTE_VERDICTS, WAY_RE } from "@gt/domain/gameJoins";

import { readNotes, writeNote } from "../../../../lib/games/joinNotes.ts";
import { readGame } from "../../../../lib/games/store.ts";
import { defineOp, READS, WRITES, type McpToolSpec } from "../op.ts";
import { gameView, GAMES_OPS_FAMILY, guard, screenIdArg, slugArg } from "./gamesShape.ts";

// `gt_games joins` and `note` (tiger S4): the screens one reply answers differently worded ways in (@gt/domain/gameJoins), a
// page at a time, each with the notes already standing on it; and the agent's verdict on one way into one, quoting the line
// (lib/games/joinNotes.ts). A note is a warning the owner reads under the screen in Checks; it changes no story, and a rewrite
// of the target or the way drops it.
//
// TOOL-RESULT ECONOMY: a join is about a kilobyte (the target's first lines, per way its screen title, label and last line),
// The Lantern Quarter has 88 of them, so a page is JOINS_PAGE and `next` is the offset of the one after it.

export const JOINS_PAGE = 10;
const JOINS_PAGE_MAX = 25;

export const GAMES_JOINS_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "joins",
    title: "Read a game's joins",
    description: "Screens entered by differently worded choices whose lines never vary: the target's first lines and per way in its screen title, label and last line, with notes standing. Paged: from, limit; screenIds narrows it.",
    input: z.object({ slug: slugArg, from: z.number().int().min(0).max(10_000).optional(), limit: z.number().int().min(1).max(JOINS_PAGE_MAX).optional(), screenIds: z.array(screenIdArg).min(1).max(JOINS_PAGE_MAX).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async ({ slug, from, limit, screenIds }) => {
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const all = joinsOf(r.value).filter((j) => screenIds === undefined || screenIds.includes(j.screenId));
      const at = from ?? 0;
      const page = all.slice(at, at + (limit ?? JOINS_PAGE));
      const { notes, dropped } = await readNotes(r.value);
      const by = new Map(notes.map((n) => [noteKey(n), n]));
      const joins = page.map(({ hash: _h, ways, ...j }) => ({
        ...j,
        ways: ways.map(({ hash: _w, ...w }) => {
          const n = by.get(noteKey({ screenId: j.screenId, way: w.way }));
          return n === undefined ? w : { ...w, note: { verdict: n.verdict, quote: n.quote, reason: n.reason } };
        }),
      }));
      const next = at + page.length < all.length ? { next: at + page.length } : {};
      return ok({ slug, total: all.length, from: at, joins, ...next, notes: notes.length, ...(dropped > 0 ? { dropped } : {}), view: gameView(slug) });
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "note",
    title: "Note a join's way",
    description: `One verdict on one way into a join: fits, or misses. quote = the game's own words it reads (target's lines, or the way's label or last line); reason <= ${NOTE_REASON_MAX}. Replaces this way's note.`,
    input: z
      .object({
        slug: slugArg,
        screenId: screenIdArg,
        way: z.string().regex(WAY_RE),
        verdict: z.enum(NOTE_VERDICTS),
        quote: z.string().trim().min(1).max(NOTE_QUOTE_MAX),
        reason: z.string().trim().min(1).max(NOTE_REASON_MAX),
      })
      .strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, ...n }, ctx) => {
      const w = await writeNote(slug, n, { by: ctx.agent.name });
      if (!w.ok) return w;
      return ok({ slug, note: { screenId: w.value.note.screenId, way: w.value.note.way, verdict: w.value.note.verdict }, ...(w.value.dropped > 0 ? { dropped: w.value.dropped } : {}), view: gameView(slug) });
    },
  }),
];
