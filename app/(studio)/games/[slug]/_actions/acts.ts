"use server";

// THE OWNER'S ACTS IN THE PRODUCTION ROOM (spark games S2 WP6a): a line's words and direction, the take a line plays,
// the picture variant a screen shows, a branch proposal kept or dropped, and the owner's words to the agent. Server
// Actions through the one action core (who, then the door, then the body, then the wire envelope); the room gets them as
// props from its page and never imports this module by value.
//
// Each act is one lib/games/acts.ts call: mutateGame under the game's lock, through the door, answered with findings.
// A read-only game (another device's) refuses every one in the store's own words, which reach the room verbatim. None
// of them spends. The say is the relay's (lib/games/relay.ts appendGameSay): the agent does the work; the app never
// calls a model.
import { ok, type Result } from "@gt/domain/errors";
import type { GameSay } from "@gt/domain/game.schema";

import { dropBranch, editLine, keepBranch, pickVariant, setActiveTake } from "../../../../../lib/games/acts.ts";
import { appendGameSay } from "../../../../../lib/games/relay.ts";
import type { Saved } from "../../../../../lib/games/store.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { actorFor, dropInput, editInput, keepInput, sayInput, takeInput, variantInput, type ActDone, type DropInput, type EditInput, type KeepInput, type SayInput, type TakeInput, type VariantInput } from "./inputs.ts";

const done = (r: Result<Saved>): Result<ActDone> => (r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length }) : r);

const edit = action("games edit line", editInput, async (i) =>
  done(await editLine(i.slug, i.screenId, i.lineId, { ...(i.text === undefined ? {} : { text: i.text }), ...(i.direction === undefined ? {} : { direction: i.direction }) }, i.expectUpdatedAt === undefined ? {} : { expectUpdatedAt: i.expectUpdatedAt })),
);
const take = action("games active take", takeInput, async (i) => done(await setActiveTake(i.slug, i.screenId, i.lineId, i.takeId)));
const variant = action("games pick variant", variantInput, async (i) => done(await pickVariant(i.slug, i.screenId, i.variantId)));
const keep = action("games keep branch", keepInput, async (i) => done(await keepBranch(i.slug, i.proposalId, i.kept)));
const drop = action("games drop branch", dropInput, async (i) => done(await dropBranch(i.slug, i.proposalId)));
const say = action("games say", sayInput, (i, who): Result<GameSay> => {
  const k = kernel();
  if (!k.ok) return k;
  return appendGameSay(k.value.store, { slug: i.slug, text: i.text, ...(i.focus === undefined ? {} : { focus: i.focus }) }, actorFor(who));
});

export async function editLineAction(input: EditInput): Promise<ActionResult<ActDone>> {
  return edit(input);
}
export async function setActiveTakeAction(input: TakeInput): Promise<ActionResult<ActDone>> {
  return take(input);
}
export async function pickVariantAction(input: VariantInput): Promise<ActionResult<ActDone>> {
  return variant(input);
}
export async function keepBranchAction(input: KeepInput): Promise<ActionResult<ActDone>> {
  return keep(input);
}
export async function dropBranchAction(input: DropInput): Promise<ActionResult<ActDone>> {
  return drop(input);
}
export async function sayAction(input: SayInput): Promise<ActionResult<GameSay>> {
  return say(input);
}
