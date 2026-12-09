"use server";

// A CHANGE AUDITIONED IN THE ROOM (tiger games-making S1): a proposal's options as Keep would write them - the search's delta and
// the first line heard differently, read on the server (lib/games/audition.ts) - and Keep from the audition, against the stamp
// the audition was made on, so a game that moved on since is refused rather than kept unseen. A revision row as a cut to flip
// (lib/games/revisions.ts revisionCut). Reading is open to whoever reads the room; Keep is the owner's, as the room's own Keep.
import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { GAME_SLUG_RE } from "@gt/domain/game.schema";
import type { Cut } from "@gt/domain/gameCut";

import { keepBranch } from "../../../../../lib/games/acts.ts";
import { auditionForRoom, type Audition, type WalkThere } from "../../../../../lib/games/audition.ts";
import { readGameNow } from "../../../../../lib/games/jobs.ts";
import { revisionCut } from "../../../../../lib/games/revisions.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { serverGames, SIDE } from "../../_port/port.ts";
import { actorFor } from "./inputs.ts";

const slug = z.string().regex(GAME_SLUG_RE);
const kept = z.array(z.number().int().min(0).max(8)).min(1).max(3);
const auditionInput = z.strictObject({ slug, proposalId: z.string().min(1).max(80), kept });
const keepInput = z.strictObject({ slug, proposalId: z.string().min(1).max(80), kept, expectUpdatedAt: z.string().max(40) });
const cutInput = z.strictObject({ slug, n: z.number().int().min(1).max(1_000_000) });

export type AuditionInput = z.input<typeof auditionInput>;
export type KeepAuditionedInput = z.input<typeof keepInput>;
export type RevisionCutInput = z.input<typeof cutInput>;
/** One combination as the room hears it; `base` is the stamp of the game it was auditioned on. */
export type AuditionAnswer = Audition & { readonly base: string; readonly from?: WalkThere };
export type KeptAnswer = { readonly updatedAt: string; readonly findings: number; readonly back?: readonly string[] };

const gameOf = async (s: string): Promise<Result<Game>> => {
  if (SIDE !== "fixture") return readGameNow(s);
  const v = await serverGames().room(s);
  return v === undefined ? err("not-found", `${s} is not a game`) : ok(v.game);
};

const audition = action("games audition", auditionInput, async (i): Promise<Result<AuditionAnswer>> => {
  const g = await gameOf(i.slug);
  return g.ok ? auditionForRoom(g.value, i.proposalId, i.kept) : g;
});
const keep = action("games keep auditioned", keepInput, async (i, who): Promise<Result<KeptAnswer>> => {
  if (actorFor(who).kind === "agent") return err("refused", "a branch is kept by the game's owner, never by an agent");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  const r = await keepBranch(i.slug, i.proposalId, i.kept, { expectUpdatedAt: i.expectUpdatedAt, by: { kind: "owner", act: "keep branch" } });
  return r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length, ...(r.value.back === undefined ? {} : { back: r.value.back }) }) : r;
});
const cut = action("games revision cut", cutInput, async (i): Promise<Result<Cut>> => (SIDE === "fixture" ? err("not-found", `${i.slug} has no revision #${i.n}`) : revisionCut(i.slug, i.n)));

export async function auditionAction(input: AuditionInput): Promise<ActionResult<AuditionAnswer>> {
  return audition(input);
}
export async function keepAuditionedAction(input: KeepAuditionedInput): Promise<ActionResult<KeptAnswer>> {
  return keep(input);
}
export async function revisionCutAction(input: RevisionCutInput): Promise<ActionResult<Cut>> {
  return cut(input);
}
