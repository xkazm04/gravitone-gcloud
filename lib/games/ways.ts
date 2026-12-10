import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { Exploration } from "@gt/domain/gameExplore";
import { penOf } from "@gt/domain/gamePen";
import { validateGame, type Finding } from "@gt/domain/gameValidate";
import { applyWayEdit, type WayEdit } from "@gt/domain/gameWays";

import { searchGame } from "./check.ts";
import { handedOwn, mutateGame, type MutateOptions, type Saved } from "./store.ts";

// THE OWNER'S PEN ON A WAY, WRITTEN (tiger C4): @gt/domain/gameWays's edits, each one `mutateGame` like ./staging.ts's stage,
// with the fields it sets marked as the owner's (@gt/domain/gamePen) so every later commit restores them. A pen mark handed
// back goes to the agent holding what it holds. Nothing here spends.
//
// THE AS-IF CHECK. Before Keep, the room plays the edit on a copy of the game as written now and answers what it would change:
// the validator's findings, and the state search's endings, stuck screens, never-open choices and unreached screens, both sides.
// The copy is never written; it searches under a stamp of its own, so the search queue (./check.ts) never takes one for the other.

export type WayDone = Saved & { readonly made?: string };

/** One owner's edit of a way or a line's condition, under the game's lock. */
export async function editWay(slug: string, e: WayEdit, o: MutateOptions = {}): Promise<Result<WayDone>> {
  let made: string | undefined;
  // The marks are the edit's own, known once it is played on the game under the lock: the store reads `own` when it commits,
  // after this function has filled it.
  const was = handedOwn(o.own);
  const own = { mark: [...(was.mark ?? [])], lift: [...(was.lift ?? [])] };
  const r = await mutateGame(
    slug,
    (g) => {
      const x = applyWayEdit(g, e);
      if (!x.ok) return x;
      made = x.value.made;
      own.mark.push(...x.value.mark);
      own.lift.push(...x.value.lift);
      return ok(x.value.game);
    },
    { ...o, own },
  );
  if (!r.ok) return r;
  return ok(made === undefined ? r.value : { ...r.value, made });
}

/** Pen marks go back to the agent, holding what they hold. A key that is not the owner's pen is refused. */
export function handBackPen(slug: string, keys: readonly string[], o: MutateOptions = {}): Promise<Result<Saved>> {
  const bad = keys.find((k) => penOf(k) === undefined);
  if (bad !== undefined) return Promise.resolve(err("invalid", `${bad} is not a line's words or a way's field`));
  return mutateGame(slug, (g): Result<Game> => ok(g), { ...o, own: { lift: keys } });
}

/* ── the as-if check ──────────────────────────────────────────────────────── */

export type Side = { readonly findings: number; readonly endings: number; readonly stuck: number; readonly neverOffered: number; readonly unreached: number; readonly complete: boolean; readonly states: number };

export type AsIf = {
  /** The stamp of the game the edit was played on: a Keep against another is a conflict. */
  readonly updatedAt: string;
  readonly before: Side;
  readonly after: Side;
  /** Findings the edit would add, in the validator's words; at most eight. */
  readonly added: readonly Finding[];
  /** Screens newly stuck, choices newly never open, screens newly unreached, endings newly lost or won. */
  readonly stuck: readonly string[];
  readonly neverOffered: readonly string[];
  readonly unreached: readonly string[];
  readonly endingsLost: readonly string[];
  readonly endingsWon: readonly string[];
  /** A new way's, line's or screen's id. */
  readonly made?: string;
};

type Search = (g: Game) => Promise<Exploration>;

const sideOf = (f: readonly Finding[], x: Exploration): Side => ({ findings: f.length, endings: x.endings.length, stuck: x.stuck.length, neverOffered: x.neverOffered.length, unreached: x.unreached.length, complete: x.complete, states: x.states });
const fresh = (a: readonly string[], b: readonly string[]): readonly string[] => b.filter((x) => !a.includes(x));
const findingKey = (f: Finding): string => `${f.kind} ${f.screenId ?? ""} ${f.at ?? ""}`;

let asIfRuns = 0;

/** The edit played on a copy of `g`, and what it would change. Nothing is written. */
export async function asIfWay(g: Game, e: WayEdit, search: Search = (x) => searchGame(x)): Promise<Result<AsIf>> {
  const x = applyWayEdit(g, e);
  if (!x.ok) return x;
  const after = { ...x.value.game, updatedAt: `${g.updatedAt}#as-if-${(asIfRuns += 1)}` };
  const [fb, fa] = [validateGame(g), validateGame(after)];
  const xb = await search(g);
  const xa = await search(after);
  const was = new Set(fb.map(findingKey));
  const ends = (y: Exploration): readonly string[] => y.endings.map((w) => w.screenId);
  return ok({
    updatedAt: g.updatedAt,
    before: sideOf(fb, xb),
    after: sideOf(fa, xa),
    added: fa.filter((f) => !was.has(findingKey(f))).slice(0, 8),
    stuck: fresh(xb.stuck.map((w) => w.screenId), xa.stuck.map((w) => w.screenId)),
    neverOffered: fresh(xb.neverOffered, xa.neverOffered),
    unreached: fresh(xb.unreached, xa.unreached),
    endingsLost: fresh(ends(xa), ends(xb)),
    endingsWon: fresh(ends(xb), ends(xa)),
    ...(x.value.made === undefined ? {} : { made: x.value.made }),
  });
}
