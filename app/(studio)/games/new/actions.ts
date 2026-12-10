"use server";

// A NEW GAME AND ITS CONCEPT PICK (spark games S2 WP6b): the folder and its game.json at the concepts stage, then the
// owner's pick among the three concepts the agent wrote. Server Actions through the one action core (who, the door,
// the body, the envelope); the page hands them to its islands as props.
//
// THE RULES ARE THE STORE'S. A slug's alphabet, a title's length and a slug that exists are lib/games/store.ts
// `createGame`'s and the game door's, and their sentence reaches the form verbatim; this door holds only the shape and
// the outer bounds. The pick is lib/games/acts.ts `pickConcept`: one mutateGame under the game's lock, refused on a
// read-only game in the store's words. Nothing here asks a model: the agent writes the concepts over its own door.
import { z } from "zod";

import { err, isAppError, ok, type AppErrorCode, type Result } from "@gt/domain/errors";
import { revByActor } from "@gt/domain/gameRevision";

import { MECHANIC_TEMPLATES } from "@gt/domain/gameMechanics";

import { pickConcept } from "../../../../lib/games/acts.ts";
import { setMechanics } from "../../../../lib/games/rules.ts";
import { createGame } from "../../../../lib/games/store.ts";
import { FoundryError } from "../../../../lib/foundry/runStore.ts";
import { action } from "../../../_server/action.ts";
import type { ActionResult } from "../../../_server/actionCore.ts";
import { actorFor } from "../[slug]/_actions/inputs.ts";

// A template (@gt/domain/gameMechanics MECHANIC_TEMPLATES: Dating, Visual novel, ...) switches its mechanics on as the
// game is made, as its preset on the room's Rules desk would (lib/games/rules.ts); absent, the game starts with none.
const TEMPLATE_IDS = MECHANIC_TEMPLATES.map((t) => t.id) as [string, ...string[]];
const createInput = z.strictObject({ slug: z.string().min(1).max(80), title: z.string().max(200), template: z.enum(TEMPLATE_IDS).optional() });
const pickInput = z.strictObject({ slug: z.string().min(1).max(80), conceptId: z.string().min(1).max(40) });

export type CreateInput = z.input<typeof createInput>;
export type PickInput = z.input<typeof pickInput>;

const codeOf = (status: number): AppErrorCode => (status === 404 ? "not-found" : status === 409 ? "conflict" : status === 422 || status === 400 ? "invalid" : "internal");

const create = action("games create", createInput, async (i): Promise<Result<{ readonly slug: string }>> => {
  try {
    const saved = await createGame(i.slug, i.title.trim());
    const t = MECHANIC_TEMPLATES.find((x) => x.id === i.template);
    if (t !== undefined) {
      const set = await setMechanics(saved.game.slug, { mechanics: t.mechanics });
      if (!set.ok) return set;
    }
    return ok({ slug: saved.game.slug });
  } catch (e) {
    if (e instanceof FoundryError) return err(codeOf(e.status), e.message);
    if (isAppError(e)) return err(e.code, e.message);
    throw e;
  }
});

const pick = action("games pick concept", pickInput, async (i, who): Promise<Result<{ readonly slug: string }>> => {
  const r = await pickConcept(i.slug, i.conceptId, { by: revByActor(actorFor(who), "pick concept") });
  return r.ok ? ok({ slug: r.value.game.slug }) : r;
});

export async function createGameAction(input: CreateInput): Promise<ActionResult<{ readonly slug: string }>> {
  return create(input);
}

export async function pickConceptAction(input: PickInput): Promise<ActionResult<{ readonly slug: string }>> {
  return pick(input);
}
