"use server";

// THE AGENT'S NOTES ON THE JOINS, FOR THE ROOM (tiger S4): the notes whose words still stand (lib/games/joinNotes.ts), read for
// Checks. Reading writes nothing and spends nothing; the notes are the agent's, written through `gt_games note`.
import { z } from "zod";

import { ok, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game.schema";
import type { JoinNote } from "@gt/domain/gameJoins";

import { readGameNow } from "../../../../../lib/games/jobs.ts";
import { readNotes } from "../../../../../lib/games/joinNotes.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { SIDE } from "../../_port/port.ts";

const notesInput = z.strictObject({ slug: z.string().regex(GAME_SLUG_RE) });
export type JoinNotesInput = z.input<typeof notesInput>;
export type JoinNotesRead = { readonly notes: readonly JoinNote[]; readonly dropped: number };

const read = action("games join notes", notesInput, async (i): Promise<Result<JoinNotesRead>> => {
  // The fixture universe keeps no notes beside its game.
  if (SIDE === "fixture") return ok({ notes: [], dropped: 0 });
  const g = readGameNow(i.slug);
  if (!g.ok) return g;
  return ok(await readNotes(g.value));
});

export async function joinNotesAction(input: JoinNotesInput): Promise<ActionResult<JoinNotesRead>> {
  return read(input);
}
