import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { gameDiff, revisionWords, type GameDiff } from "@gt/domain/gameDiff";
import { cutOf, type Cut } from "@gt/domain/gameCut";
import { revertIn } from "@gt/domain/gameRevert";
import { sidesOf, type RevBy, type Revision } from "@gt/domain/gameRevision";

import { readRevisions } from "./history.ts";
import { gameDir, isGameSlug, mutateGame, readGame, type MutateOptions, type OwnedChange, type Saved } from "./store.ts";

// A GAME'S REVISIONS READ AND PUT BACK (tiger games-making C2): the rows of ./history.ts as the room lists them, one row's
// screens compared in story words (@gt/domain/gameDiff), and the owner's revert - one mutateGame that writes back that row's
// before-images (@gt/domain/gameRevert revertIn), the history read inside the game's lock so no write lands between the
// rows read and the revert written. The revert is itself a row; the owner's staging is held by the store as for any write.

/** A row as the room lists it. */
export type RevisionRow = {
  readonly n: number;
  readonly at: string;
  readonly by?: RevBy;
  readonly words: string;
  readonly screens: number;
  readonly findings: Revision["findings"];
  readonly folded?: number;
  readonly created?: true;
};

const rowOf = (r: Revision): RevisionRow => ({
  n: r.n,
  at: r.at,
  ...(r.by === undefined ? {} : { by: r.by }),
  words: revisionWords(r),
  screens: r.screens.length,
  findings: r.findings,
  ...(r.folded === undefined ? {} : { folded: r.folded }),
  ...(r.created === undefined ? {} : { created: r.created }),
});

const guard = async <T>(slug: string, f: () => Promise<Result<T>>): Promise<Result<T>> => {
  if (!isGameSlug(slug)) return err("not-found", `\`${slug.slice(0, 64)}\` is not a game`);
  try {
    return await f();
  } catch (e) {
    const status = (e as { status?: unknown }).status;
    return err(status === 404 ? "not-found" : status === 422 ? "invalid" : "internal", e instanceof Error ? e.message : String(e));
  }
};

/** The game's rows, newest first. */
export const listRevisions = (slug: string): Promise<Result<readonly RevisionRow[]>> => guard(slug, async () => ok((await readRevisions(gameDir(slug))).map(rowOf).reverse()));

/** Row `n`'s screens and keys compared: the game just before it and just after, in story words. */
export const revisionDiff = (slug: string, n: number): Promise<Result<GameDiff & { readonly n: number }>> =>
  guard(slug, async () => {
    const rows = await readRevisions(gameDir(slug));
    const sides = sidesOf(rows, await readGame(slug), n);
    if (sides === undefined) return err("not-found", `${slug} has no revision #${n}`);
    const row = rows.find((r) => r.n === n) as Revision;
    return ok({ n, ...gameDiff(sides.before, sides.after, new Set(row.screens.map((w) => w.id))) });
  });

/** Row `n` as a cut to flip in the player: what it changed, as it stood before and after (@gt/domain/gameCut). */
export const revisionCut = (slug: string, n: number): Promise<Result<Cut>> =>
  guard(slug, async () => {
    const c = cutOf(await readRevisions(gameDir(slug)), await readGame(slug), n);
    return c === undefined ? err("not-found", `${slug} has no revision #${n}`) : ok(c);
  });

export type RevertDone = Saved & { readonly refused: readonly string[]; readonly renamed: Readonly<Record<string, string>> };

/** The owner puts row `n` back: refused per screen where a later row touched the same field, a removed screen back under a
 *  fresh id when its own is retired. */
export async function revertRevision(slug: string, n: number, o: MutateOptions = {}): Promise<Result<RevertDone>> {
  let refused: readonly string[] = [];
  let renamed: Readonly<Record<string, string>> = {};
  let own: OwnedChange = {};
  const w = await mutateGame(
    slug,
    async (g: Game): Promise<Result<Game>> => {
      const r = revertIn(g, await readRevisions(gameDir(slug)), n);
      if (!r.ok) return r;
      refused = r.value.refused;
      renamed = r.value.renamed;
      own = r.value.own;
      return ok(r.value.game);
    },
    { ...o, own: () => own, by: o.by ?? { kind: "owner", act: `revert #${n}` } },
  );
  return w.ok ? ok({ ...w.value, refused, renamed }) : w;
}
