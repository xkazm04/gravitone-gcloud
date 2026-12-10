import { z } from "zod";

import { err, ok } from "@gt/domain/errors";
import { gameStageOf } from "@gt/domain/game";
import { TURN_ID_RE } from "@gt/domain/game.schema";
import { LOOK_KINDS, LOOK_PROPOSAL, proposeLookIn, type LookProposed } from "@gt/domain/gameLookPropose";

import { mutateGame } from "../../../../lib/games/store.ts";
import { shownLook } from "../../../(studio)/games/_port/look.ts";
import { defineOp, WRITES, type McpToolSpec } from "../op.ts";
import { gameView, GAMES_OPS_FAMILY, slugArg } from "./gamesShape.ts";

// THE AGENT PROPOSES LOOKS (spark games S3 WP-L2): `gt_games look_propose` - exactly three HUD styles, art styles
// or shells, appended to the game's look as one round. What it does to the look is @gt/domain/gameLookPropose (pure): the
// door stamps `origin: "agent"` and the round, mints ids, reads each item through the look's door (the curated faces,
// the bounds) and makes room oldest first, naming every item it drops.
//
// THE WRITE is the owner's acts' write: lib/games/store.ts mutateGame - the read and the write under the game's lock, a
// compare-and-swap on `updatedAt` when the caller sends the one it read, the read-only refusal in the store's words,
// the door, the know-how afterWrite. Writing is not spending: like `write`, an act-scope token may make it.
//
// It starts from the look as the room shows it (app/(studio)/games/_port/look.ts shownLook, as the owner's acts do): on
// a game that holds no look yet, the stand-ins the room showed are written down beside the round - tagged as stand-ins
// still - so proposing HUDs never empties the art the desk was showing.
//
// THE ANSWER IS PAIRED. With `replying` (the say's turnId), the act files the agent's `games.turn` answering that say,
// naming the round's three, after the look is written - so the room's re-read on that turn finds them, and the say
// reads answered. The say is checked before anything is written: a `replying` the game never heard refuses the act.
// No `replying`: nothing is answered, and the agent answers with `turn` itself.

const KIND_WORDS = { hud: "HUD styles", art: "art styles", shell: "shells" } as const;

/** The turn's words: the round and the three, by name. */
export const proposedText = (p: Pick<LookProposed, "kind" | "round" | "names">): string => `Three ${KIND_WORDS[p.kind]}, round ${p.round}: ${p.names.join(" · ")}.`;

export const GAMES_LOOK_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "look_propose",
    title: "Propose three looks",
    description: "Propose exactly 3 HUD styles, art styles or shells (kind; read shell=guide first), appended as one round; origin and round are stamped. replying = the say's turnId files the answering turn. Picking is the owner's.",
    input: z
      .object({
        slug: slugArg,
        kind: z.enum(LOOK_KINDS),
        items: z.array(z.unknown()).length(LOOK_PROPOSAL),
        replying: z.string().regex(TURN_ID_RE).optional(),
        expectUpdatedAt: z.string().min(10).max(40).optional(),
      })
      .strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, kind, items, replying, expectUpdatedAt }, ctx) => {
      const k = ctx.deps.store();
      if (!k.ok) return k;
      const { appendGameTurn } = await import("../../../../lib/games/relay.ts");
      if (replying !== undefined) {
        const said = appendGameTurn(k.value, { slug, replyTo: replying, text: "look_propose" }, ctx.agent.actor, true);
        if (!said.ok) return said;
      }
      let done: LookProposed | undefined;
      const w = await mutateGame(
        slug,
        (g) => {
          const p = proposeLookIn(g, shownLook(g).look, kind, items);
          if (!p.ok) return p;
          done = p.value;
          return ok(p.value.game);
        },
        { by: { kind: "agent", act: "look_propose" }, ...(expectUpdatedAt === undefined ? {} : { expectUpdatedAt }) },
      );
      if (!w.ok) return w;
      const p = done as LookProposed | undefined;
      if (p === undefined) return err("internal", "look_propose: the write landed without its round");
      const s = w.value;
      const answer = { slug, stage: gameStageOf(s.game), findings: s.findings, kind, round: p.round, ids: p.ids, dropped: p.dropped, updatedAt: s.game.updatedAt };
      if (replying === undefined) return ok({ ...answer, view: gameView(slug) });
      const t = appendGameTurn(k.value, { slug, replyTo: replying, text: proposedText(p) }, ctx.agent.actor);
      return ok({ ...answer, ...(t.ok ? { turnId: t.value.turnId } : { turnRefused: t.error.message }), view: gameView(slug) });
    },
  }),
];
