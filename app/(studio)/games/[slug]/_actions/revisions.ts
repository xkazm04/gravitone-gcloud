"use server";

// A GAME'S REVISIONS IN THE ROOM (tiger games-making C2): the rows of its history (lib/games/history.ts), one row's change
// in story words, and the owner's revert of one row (lib/games/revisions.ts revertRevision: one mutateGame, refused per
// screen a later row touched, itself a row). Reading is open to whoever reads the room; the revert is the owner's - an
// act-scope token is refused, as on the staging and rules desks. The fixture side has no history and no game to write.
import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import type { GameDiff } from "@gt/domain/gameDiff";
import { GAME_SLUG_RE } from "@gt/domain/game.schema";

import { listRevisions, revertRevision, revisionDiff, type RevisionRow } from "../../../../../lib/games/revisions.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { SIDE } from "../../_port/port.ts";
import { actorFor } from "./inputs.ts";

const slug = z.string().regex(GAME_SLUG_RE);
const n = z.number().int().min(1).max(1_000_000);
const listInput = z.strictObject({ slug });
const diffInput = z.strictObject({ slug, n });
const revertInput = z.strictObject({ slug, n, expectUpdatedAt: z.string().max(40).optional() });

export type RevisionsInput = z.input<typeof listInput>;
export type RevisionDiffInput = z.input<typeof diffInput>;
export type RevertInput = z.input<typeof revertInput>;
/** A revert as the room hears it: the stamp it wrote, the findings after, what it held back and what came back renamed. */
export type RevertAnswer = { readonly updatedAt: string; readonly findings: number; readonly refused: readonly string[]; readonly renamed: Readonly<Record<string, string>>; readonly back?: readonly string[] };
export type RevisionDiffAnswer = GameDiff & { readonly n: number };

const list = action("games revisions", listInput, async (i): Promise<Result<readonly RevisionRow[]>> => (SIDE === "fixture" ? ok([]) : listRevisions(i.slug)));
const diff = action("games revision diff", diffInput, async (i): Promise<Result<RevisionDiffAnswer>> =>
  SIDE === "fixture" ? err("not-found", `${i.slug} has no revision #${i.n}`) : revisionDiff(i.slug, i.n),
);
const revert = action("games revert revision", revertInput, async (i, who): Promise<Result<RevertAnswer>> => {
  if (actorFor(who).kind === "agent") return err("refused", "a revision is reverted by the game's owner, never by an agent");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  const r = await revertRevision(i.slug, i.n, { by: { kind: "owner", act: `revert #${i.n}` }, ...(i.expectUpdatedAt === undefined ? {} : { expectUpdatedAt: i.expectUpdatedAt }) });
  if (!r.ok) return r;
  const { game, findings, refused, renamed, back } = r.value;
  return ok({ updatedAt: game.updatedAt, findings: findings.length, refused, renamed, ...(back === undefined ? {} : { back }) });
});

export async function revisionsAction(input: RevisionsInput): Promise<ActionResult<readonly RevisionRow[]>> {
  return list(input);
}
export async function revisionDiffAction(input: RevisionDiffInput): Promise<ActionResult<RevisionDiffAnswer>> {
  return diff(input);
}
export async function revertRevisionAction(input: RevertInput): Promise<ActionResult<RevertAnswer>> {
  return revert(input);
}
