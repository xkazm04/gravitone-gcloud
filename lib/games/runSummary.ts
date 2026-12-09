import type { Game } from "@gt/domain/game";
import type { LiveRun } from "@gt/domain/gameWorld";

// A LIVE RUN IN ONE ROW (spark dating-sim WP-E), for the owner's Heart desk and the agent's `runs` read. A run
// (./runs.ts) is summed up from its own screens: how many live scenes, the highest beat a scene led onto, the ending one
// reached, and the pictures - a bank hit is a picture the run did not paint. Pure: the room imports it in the browser.

export type RunSummary = {
  readonly id: string;
  readonly at: string;
  readonly screens: number;
  /** The highest landmark beat a live scene led onto. */
  readonly beat?: number;
  /** The ending a live scene led onto, by name. */
  readonly ending?: string;
  readonly hits: number;
  readonly draws: number;
  readonly kept?: string;
  readonly trial?: string;
};

/** A run in a row: its scenes, the beat and ending it reached, its pictures. */
export function runSummary(game: Pick<Game, "screens">, run: LiveRun): RunSummary {
  const byId = new Map(game.screens.map((s) => [s.id, s]));
  const tos = run.screens.flatMap((s) => [...s.choices.map((c) => c.to), ...(s.next ?? []).map((r) => r.to)]);
  const beats = tos.flatMap((id) => {
    const b = byId.get(id)?.landmark?.beat;
    return b === undefined ? [] : [b];
  });
  const ending = run.screens.find((s) => s.ending !== undefined)?.ending?.name ?? tos.map((id) => byId.get(id)?.ending?.name).find((n) => n !== undefined);
  const pictures = Object.keys(run.pictures).length;
  return {
    id: run.id,
    at: run.at,
    screens: run.screens.length,
    ...(beats.length === 0 ? {} : { beat: Math.max(...beats) }),
    ...(ending === undefined ? {} : { ending }),
    hits: Math.max(0, pictures - run.paints),
    draws: run.paints,
    ...(run.kept === undefined ? {} : { kept: run.kept }),
    ...(run.trial === undefined ? {} : { trial: run.trial }),
  };
}
