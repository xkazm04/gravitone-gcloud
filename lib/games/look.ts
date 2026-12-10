import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { GameLook, HudOrnament, HudOrnamentSlot } from "@gt/domain/gameLook";
import { dropHudIn, landOrnamentIn, landSampleIn, pickArtIn, pickHudIn, pickShellIn, saveTweakIn } from "@gt/domain/gameLookActs";
import { parseHudStyle } from "@gt/domain/gameLook.schema";

import { lookIn } from "./lookDraw.ts";
import { mutateGame, type MutateOptions, type Saved } from "./store.ts";

// THE OWNER'S ACTS ON A GAME'S LOOK (spark games S3 WP-L1), beside ./acts.ts and like them one `mutateGame` each: the
// read and the write under the game's lock, a compare-and-swap on `updatedAt`, the door, the findings; a read-only game
// is refused by mutateGame's own sentence. The agent proposes HUD styles, art styles and shells; the owner picks, tunes and drops a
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

/** The five acts over one write: the store's (below), or the fixture side's in-memory one. */
export function lookActsOn(mutate: Mutate) {
  return {
    pickHud: (slug: string, id: string | null, o: LookOptions = {}): Promise<Result<Saved>> => mutate(slug, (g) => pickHudIn(g, lookFrom(g, o.shown), id), o),
    pickArt: (slug: string, id: string | null, o: LookOptions = {}): Promise<Result<Saved>> => mutate(slug, (g) => pickArtIn(g, lookFrom(g, o.shown), id), o),
    /** null = the engine's plain shell. */
    pickShell: (slug: string, id: string | null, o: LookOptions = {}): Promise<Result<Saved>> => mutate(slug, (g) => pickShellIn(g, lookFrom(g, o.shown), id), o),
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

export const { pickHud, pickArt, pickShell, saveTweak, dropHud } = lookActsOn(mutateGame);

/* ── What a drawing job leaves (S3 WP-L3) ─────────────────────────────────── */
//
// The game-art producer's landings, each one mutateGame: the read and the write under the game's lock, so an owner act
// between the job's draw and its landing is never lost, and a read-only game is refused in the store's own sentence.
// The look written to is the game's own, else `seed` (the look the room showed at the ask) - written down whole, as a
// first owner act would. An item the look no longer holds is refused `not-found`: nothing is written, and the drawn
// blob stays in the store, its sha in the job's ledger.

/** A sample onto its art style (never onto the screen, whose picture and variants are the screen's own). */
export function landSample(slug: string, artId: string, sample: { readonly screenId?: string; readonly sha: string; readonly dry: boolean }, seed?: GameLook): Promise<Result<Saved>> {
  return mutateGame(slug, (g) => landSampleIn(g, lookIn(g, seed), artId, sample), { by: { kind: "job", act: "land art sample" } });
}

/** One ornament onto its HUD (a proposal or a tuned copy). */
export function landOrnament(slug: string, hudId: string, slot: HudOrnamentSlot, ornament: HudOrnament, seed?: GameLook): Promise<Result<Saved>> {
  return mutateGame(slug, (g) => landOrnamentIn(g, lookIn(g, seed), hudId, slot, ornament), { by: { kind: "job", act: "land ornament" } });
}
