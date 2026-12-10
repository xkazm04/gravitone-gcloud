import path from "node:path";

import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { joinsOf, liveNotes, noteKey, NOTE_QUOTE_MAX, NOTE_REASON_MAX, NOTE_VERDICTS, quoteHeld, WAY_RE, wayOf, type JoinNote } from "@gt/domain/gameJoins";

import { readJson, writeJsonAtomic } from "../foundry/runStore.ts";
import { gameDir, readGame } from "./store.ts";

// THE AGENT'S NOTES ON THE JOINS (tiger S4): beside game.json as `join-notes.json`, never inside it - a note is the agent's
// reading of the owner's words, not the owner's story, and it must not move the game's updatedAt. One note per way into a
// join; a second one on the same way replaces the first. A note whose target's or way's words moved is dropped on the next
// read and the next write (@gt/domain/gameJoins liveNotes): the split or the rewrite that answered it clears it.
//
// A NOTE QUOTES THE GAME. Its quote must be the game's own words - a part of the target's lines or of the way's label or last
// line - and its reason fits in NOTE_REASON_MAX characters: a verdict that cannot point at a line is not one the owner can
// check. Writes to one game's notes go one at a time in this process.

export const JOIN_NOTES_FILE = "join-notes.json";

const noteSchema = z.strictObject({
  screenId: z.string().regex(/^s-[0-9]{1,5}$/),
  way: z.string().regex(WAY_RE),
  verdict: z.enum(NOTE_VERDICTS),
  quote: z.string().trim().min(1).max(NOTE_QUOTE_MAX),
  reason: z.string().trim().min(1).max(NOTE_REASON_MAX),
  targetHash: z.string().min(1).max(32),
  wayHash: z.string().min(1).max(32),
  by: z.string().min(1).max(80),
  at: z.string().min(1).max(40),
});
const fileSchema = z.strictObject({ notes: z.array(noteSchema).max(5_000) });

const fileOf = (slug: string): string => path.join(gameDir(slug), JOIN_NOTES_FILE);

/** Every note on file, as written (stale ones included); none for a file that is missing or unreadable. */
async function onFile(slug: string): Promise<readonly JoinNote[]> {
  const raw = await readJson<unknown>(fileOf(slug), { notes: [] }).catch(() => ({ notes: [] }));
  const p = fileSchema.safeParse(raw);
  return p.success ? p.data.notes : [];
}

/** The notes whose words still stand, for a game as it reads now. */
export async function readNotes(g: Game): Promise<{ readonly notes: readonly JoinNote[]; readonly dropped: number }> {
  const { live, dropped } = liveNotes(g, await onFile(g.slug));
  return { notes: live, dropped };
}

/** What the agent writes: the hashes and the stamp are the server's. */
export type NoteIn = Pick<JoinNote, "screenId" | "way" | "verdict" | "quote" | "reason">;

const queue = new Map<string, Promise<unknown>>();
function oneAtATime<T>(slug: string, f: () => Promise<T>): Promise<T> {
  const mine = (queue.get(slug) ?? Promise.resolve()).then(f, f);
  queue.set(
    slug,
    mine.then(
      () => undefined,
      () => undefined,
    ),
  );
  return mine;
}

/** Writes one note on a join's way, read against the game as it is now; stale notes are pruned in the same write. */
export function writeNote(slug: string, n: NoteIn, o: { readonly by: string; readonly now?: number }): Promise<Result<{ readonly note: JoinNote; readonly dropped: number }>> {
  return oneAtATime(slug, async () => {
    let g: Game;
    try {
      g = await readGame(slug);
    } catch {
      return err("not-found", `there is no game ${slug.slice(0, 64)}`);
    }
    if (g.readOnly !== undefined) return err("refused", `${slug} is read-only here: the device ${g.readOnly.owner} owns it`);
    const at = wayOf(joinsOf(g), n.screenId, n.way);
    if (at === undefined) return err("not-found", `${n.screenId} is not a join with the way ${n.way} in ${slug}`);
    if (!quoteHeld(g, n.screenId, at.way, n.quote)) return err("invalid", `the quote is not words of ${n.screenId}'s lines, nor of ${n.way}'s label or last line`);
    const note: JoinNote = { ...n, quote: n.quote.trim(), reason: n.reason.trim(), targetHash: at.join.hash, wayHash: at.way.hash, by: o.by, at: new Date(o.now ?? Date.now()).toISOString() };
    const { live, dropped } = liveNotes(g, await onFile(slug));
    const notes = [...live.filter((x) => noteKey(x) !== noteKey(note)), note];
    await writeJsonAtomic(fileOf(slug), { notes });
    return ok({ note, dropped });
  });
}
