import { err, ok, type Result } from "@gt/domain/errors";
import type { Game, Screen } from "@gt/domain/game";
import { asIf, combinations } from "@gt/domain/gameAsIf";
import { exploreDelta, failingWalks, type SearchDelta } from "@gt/domain/gameDelta";
import { firstChanges, type FirstChange } from "@gt/domain/gameFirst";
import { reachTo } from "@gt/domain/gameReach";
import type { Searched } from "@gt/domain/gameReadings";
import { validateGame } from "@gt/domain/gameValidate";

import { searchGame } from "./check.ts";

// A CHANGE AUDITIONED BEFORE IT IS KEPT (tiger games-making S1, after P19/P14/P21): a proposal's options, alone and in pairs, each
// as the game would be if Keep wrote it (@gt/domain/gameAsIf, Keep's own merge) - the search's delta against the game as it is,
// the first line heard differently past every choice it touches, and the walk to the proposal's fork the player starts from.
// A pair Keep would refuse answers Keep's sentence and nothing else. Nothing is written; the searches run on the one queue
// (./check.ts), joined by content.

/** The walk from the start to a screen, as the player's `walk` takes it. */
export type WalkThere = { readonly picks: readonly string[]; readonly to: string; readonly fails?: readonly number[] };

export type Audition = {
  /** The options kept, 0-based. */
  readonly kept: readonly number[];
  /** Keep's refusal of this combination, verbatim; nothing else is answered with it. */
  readonly conflict?: string;
  readonly delta?: SearchDelta;
  readonly findings?: number;
  readonly first?: readonly FirstChange[];
};

/** The fewest picks to `screenId` in `g`; undefined when no play reaches it. */
export function walkThere(g: Game, screenId: string): WalkThere | undefined {
  const path = reachTo(g, screenId);
  if (path === null) return undefined;
  const picks: string[] = [];
  const fails: number[] = [];
  for (const st of path.path) {
    if (st.via === undefined || !("choice" in st.via)) continue;
    if (st.via.roll?.ok === false) fails.push(picks.length);
    picks.push(st.via.choice);
  }
  return { picks, to: screenId, ...(fails.length === 0 ? {} : { fails }) };
}

/** One combination auditioned against the game's own search (`base`, searched once by the caller). */
export async function auditionOf(g: Game, base: Searched, proposalId: string, kept: readonly number[], o: { readonly first?: boolean } = {}): Promise<Audition> {
  const cut = asIf(g, { proposal: proposalId, kept });
  if (!cut.ok) return { kept, conflict: cut.error.message };
  const x = await searchGame(cut.value);
  const delta = exploreDelta(base, x, { before: failingWalks(g), after: failingWalks(cut.value) });
  return { kept, delta, findings: validateGame(cut.value).length, ...(o.first === false ? {} : { first: firstChanges(g, cut.value) }) };
}

/** Two options that both write one screen's choice of one id: the pair Keep's conflict check has to read. */
export const shareChoice = (a: readonly Screen[], b: readonly Screen[]): boolean =>
  a.some((x) => b.some((y) => y.id === x.id && y.choices.some((c) => x.choices.some((d) => d.id === c.id))));

/** Every option alone, and the pairs (the agent's answer to propose_branches): the delta and findings, no first lines. A pair
 *  costs a search of its own (~3.7 s on a 512k-state game, measured 2026-12-09), so a pair is read only when asked for, or
 *  when its two options touch one choice - Keep's conflict, if there is one, is in that pair. */
export async function auditionAll(g: Game, proposalId: string, o: { readonly pairs?: boolean } = {}): Promise<Result<readonly Audition[]>> {
  const p = (g.proposals ?? []).find((x) => x.id === proposalId);
  if (p === undefined) return err("not-found", `${g.slug} has no branch proposal ${proposalId}`);
  const base = await searchGame(g);
  const out: Audition[] = [];
  for (const kept of combinations(p.options.length)) {
    const [a, b] = kept;
    const pair = b !== undefined && a !== undefined;
    if (pair && o.pairs !== true && !shareChoice(p.options[a] ?? [], p.options[b] ?? [])) continue;
    out.push(await auditionOf(g, base, proposalId, kept, { first: false }));
  }
  return ok(out);
}

/** One combination for the room: the audition, and the walk to the fork on the as-if game. */
export async function auditionForRoom(g: Game, proposalId: string, kept: readonly number[]): Promise<Result<Audition & { readonly from?: WalkThere; readonly base: string }>> {
  const p = (g.proposals ?? []).find((x) => x.id === proposalId);
  if (p === undefined) return err("not-found", `${g.slug} has no branch proposal ${proposalId}`);
  const a = await auditionOf(g, await searchGame(g), proposalId, kept);
  const cut = asIf(g, { proposal: proposalId, kept });
  const from = cut.ok ? walkThere(cut.value, p.from) : undefined;
  return ok({ ...a, base: g.updatedAt, ...(from === undefined ? {} : { from }) });
}
