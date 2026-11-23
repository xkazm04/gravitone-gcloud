import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { GameLook } from "@gt/domain/gameLook";
import { dropHudIn, pickArtIn, pickHudIn, saveTweakIn } from "@gt/domain/gameLookActs";
import { parseHudStyle } from "@gt/domain/gameLook.schema";

import { mutateGame, type MutateOptions, type Saved } from "./store.ts";

// THE OWNER'S ACTS ON A GAME'S LOOK (spark games S3 WP-L1), beside ./acts.ts and like them one `mutateGame` each: the
// read and the write under the game's lock, a compare-and-swap on `updatedAt`, the door, the findings; a read-only game
// is refused by mutateGame's own sentence. The agent proposes HUD and art styles; the owner picks, tunes and drops a
// tuned copy. None of them spends.
//
// What each act does to the look is @gt/domain/gameLookActs (pure, shared with the room's optimistic draw): a kept
// tweak is a NEW HudStyle naming its proposal as `parent`, and a proposal is never rewritten or dropped.
//
// THE LOOK AS SHOWN. A game that holds no look is shown the fixture universe's stand-ins
// (app/(studio)/games/_port/look.ts, the one place that rule lives); an act starts from the look as the room showed
// it, which the caller hands in as `shown` - computed from the game read under the lock, so it is the game the act
// lands on - and the first act on such a game writes that look down. Without `shown`, the game's own look.

export type LookOptions = MutateOptions & {
  /** The look as the room shows the game: its own, else the stand-ins. */
  readonly shown?: (g: Game) => GameLook;
};

/** The one write the acts go through: the store's `mutateGame`, or the fixture side's in-memory twin. */
export type Mutate = (slug: string, fn: (g: Game) => Result<Game>, o?: MutateOptions) => Promise<Result<Saved>>;

/** The look an act starts from. */
export const lookFrom = (g: Game, shown: LookOptions["shown"]): GameLook => shown?.(g) ?? g.look ?? {};

/** The four acts over one write: the store's (below), or the fixture side's in-memory one. */
export function lookActsOn(mutate: Mutate) {
  return {
    pickHud: (slug: string, id: string | null, o: LookOptions = {}): Promise<Result<Saved>> => mutate(slug, (g) => pickHudIn(g, lookFrom(g, o.shown), id), o),
    pickArt: (slug: string, id: string | null, o: LookOptions = {}): Promise<Result<Saved>> => mutate(slug, (g) => pickArtIn(g, lookFrom(g, o.shown), id), o),
    saveTweak: async (slug: string, parentId: string, hud: unknown, o: LookOptions = {}): Promise<Result<Saved & { readonly id: string }>> => {
      const h = parseHudStyle(hud);
      if (!h.ok) return h;
      let id = "";
      const r = await mutate(
        slug,
        (g) => {
          const t = saveTweakIn(g, lookFrom(g, o.shown), parentId, h.value);
          if (!t.ok) return t;
          id = t.value.id;
          return ok(t.value.game);
        },
        o,
      );
      return r.ok ? ok({ ...r.value, id }) : r;
    },
    dropHud: (slug: string, id: string, o: LookOptions = {}): Promise<Result<Saved>> => mutate(slug, (g) => dropHudIn(g, lookFrom(g, o.shown), id), o),
  };
}

export const { pickHud, pickArt, saveTweak, dropHud } = lookActsOn(mutateGame);
