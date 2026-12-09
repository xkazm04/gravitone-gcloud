import { err, ok, type Result } from "./errors.ts";
import type { Game, Screen } from "./game.ts";

// A GAME AS IF A CHANGE WERE KEPT (tiger games-making S1, after P19), pure: the one merge Keep writes (lib/games/acts.ts
// keepBranch) and the audition plays, so what the owner tries before Keep is what Keep would write - a combination Keep
// refuses is refused here in the same words.
//
// The as-if game carries a stamp of its own: the player reads a running play against a changed game only when the stamp
// differs (@gt/player Player.setGame), and the search no longer joins games by stamp but by content (lib/games/check.ts).

/**
 * Screens of several kept options merged by id, as the agent's "as if kept" findings read them (an option may restate
 * the `from` screen with its new choice). A screen two kept options both restate keeps the first's fields and gains the
 * other's choices; two choices with one id and different content are a conflict, not a silent pick.
 */
export function mergeKept(held: readonly Screen[], options: readonly (readonly Screen[])[]): Result<readonly Screen[]> {
  const next = [...held];
  const at = new Map(next.map((s, i) => [s.id, i]));
  const restated = new Set<string>();
  for (const option of options) {
    for (const s of option) {
      const i = at.get(s.id);
      if (i === undefined) {
        at.set(s.id, next.length);
        next.push(s);
      } else if (!restated.has(s.id)) next[i] = s;
      else {
        const first = next[i] as Screen;
        const choices = [...first.choices];
        for (const c of s.choices) {
          const same = choices.find((x) => x.id === c.id);
          if (same === undefined) choices.push(c);
          else if (JSON.stringify(same) !== JSON.stringify(c)) return err("conflict", `two kept options give ${s.id} a different choice ${c.id}; keep one of them`);
        }
        next[i] = { ...first, choices };
      }
      restated.add(s.id);
    }
  }
  return ok(next);
}

/** A proposal's options kept, by index (0-based). */
export type KeptChange = { readonly proposal: string; readonly kept: readonly number[] };

/** The stamp of an as-if game: the base's, moved on by a millisecond per kept combination, so each cut differs from the
 *  base and from every other cut of it. */
export function asIfStamp(base: string, kept: readonly number[]): string {
  const t = Date.parse(base);
  const bits = kept.reduce((m, k) => m | (1 << k), 0);
  return Number.isFinite(t) ? new Date(t + 1 + bits).toISOString() : `${base}+${bits}`;
}

/** The game as if `change` were kept, with its own stamp; the proposal stays as it is (a cut is played, not written). */
export function asIf(g: Game, change: KeptChange): Result<Game> {
  const p = (g.proposals ?? []).find((x) => x.id === change.proposal);
  if (p === undefined) return err("not-found", `${g.slug} has no branch proposal ${change.proposal}`);
  const picks = [...new Set(change.kept)].sort((a, b) => a - b);
  if (picks.length === 0) return err("invalid", `keeping ${change.proposal} names at least one of its options`);
  const bad = picks.find((k) => !Number.isInteger(k) || p.options[k] === undefined);
  if (bad !== undefined) return err("not-found", `${change.proposal} has no option ${bad + 1}`);
  const screens = mergeKept(g.screens, picks.map((k) => p.options[k] ?? []));
  return screens.ok ? ok({ ...g, screens: screens.value, updatedAt: asIfStamp(g.updatedAt, picks) }) : screens;
}

/** Every combination of a proposal's options worth auditioning: each alone, then each pair. */
export const combinations = (options: number): readonly (readonly number[])[] => {
  const one = Array.from({ length: options }, (_, k) => [k]);
  const two = one.flatMap(([a = 0]) => one.filter(([b = 0]) => b > a).map(([b = 0]) => [a, b]));
  return [...one, ...two];
};
