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
//
// THE LOOK (WP-L1): a HUD or art style picked, a tweak kept as a tuned HUD, a tuned HUD dropped - lib/games/look.ts,
// each against the stamp the room read. On the fixture side they land in the fixture's memory (../../_port/fixture.ts
// fixtureMutate) through the same acts. They start from the look as the room shows it (../../_port/look.ts).
//
// THE SHELL (spark game-engine WP-B1): picked the same way, null for the engine's plain one, and the owner's alone: an
// act-scope token is refused, since the model that drew three may not choose between them. `readShellAction` answers one
// shell's stylesheet; the room itself carries none.
import { err, ok, type Result } from "@gt/domain/errors";
import type { GameSay } from "@gt/domain/game.schema";
import type { ShellStyle } from "@gt/domain/gameLook";
import { revByActor } from "@gt/domain/gameRevision";

import { dropBranch, editLine, keepBranch, pickVariant, setActiveTake } from "../../../../../lib/games/acts.ts";
import { lookActsOn, type LookOptions } from "../../../../../lib/games/look.ts";
import { mutateGame } from "../../../../../lib/games/store.ts";
import { appendGameSay } from "../../../../../lib/games/relay.ts";
import type { Saved } from "../../../../../lib/games/store.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import type { Principal } from "../../../../../lib/principal.ts";
import { action } from "../../../../_server/action.ts";
import { fixtureMutate } from "../../_port/fixture.ts";
import { shownLook } from "../../_port/look.ts";
import { serverGames, SIDE } from "../../_port/port.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import {
  actorFor,
  dropHudInput,
  dropInput,
  editInput,
  keepInput,
  pickLookInput,
  readShellInput,
  saveTweakInput,
  sayInput,
  takeInput,
  variantInput,
  type ActDone,
  type DropHudInput,
  type DropInput,
  type EditInput,
  type KeepInput,
  type PickLookInput,
  type ReadShellInput,
  type SaveTweakInput,
  type SayInput,
  type TakeInput,
  type TweakDone,
  type VariantInput,
} from "./inputs.ts";

const done = (r: Result<Saved>): Result<ActDone> => (r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length }) : r);

const by = (who: Principal, act: string) => ({ by: revByActor(actorFor(who), act) });
// A line edited here is the owner's from then on (lib/games/acts.ts editLine marks it), so an agent's token is refused: the
// agent writes lines through gt_games write, and never makes a mark of the owner's.
const edit = action("games edit line", editInput, async (i, who) =>
  actorFor(who).kind === "agent" ? err("refused", "a line edited here is the owner's; an agent writes lines through gt_games write") : done(await editLine(i.slug, i.screenId, i.lineId, { ...(i.text === undefined ? {} : { text: i.text }), ...(i.direction === undefined ? {} : { direction: i.direction }) }, { ...by(who, "edit line"), ...(i.expectUpdatedAt === undefined ? {} : { expectUpdatedAt: i.expectUpdatedAt }) })),
);
const take = action("games active take", takeInput, async (i, who) => done(await setActiveTake(i.slug, i.screenId, i.lineId, i.takeId, by(who, "active take"))));
const variant = action("games pick variant", variantInput, async (i, who) => done(await pickVariant(i.slug, i.screenId, i.variantId, by(who, "pick variant"))));
const keep = action("games keep branch", keepInput, async (i, who) => done(await keepBranch(i.slug, i.proposalId, i.kept, by(who, "keep branch"))));
const drop = action("games drop branch", dropInput, async (i, who) => done(await dropBranch(i.slug, i.proposalId, by(who, "drop branch"))));
const look = () => lookActsOn(SIDE === "fixture" ? fixtureMutate : mutateGame);
const lookOpts = (expectUpdatedAt: string | undefined, who: Principal, act: string): LookOptions => ({ shown: (g) => shownLook(g).look, ...by(who, act), ...(expectUpdatedAt === undefined ? {} : { expectUpdatedAt }) });
const pickHud = action("games pick HUD", pickLookInput, async (i, who) => done(await look().pickHud(i.slug, i.id, lookOpts(i.expectUpdatedAt, who, "pick HUD"))));
const pickArt = action("games pick art style", pickLookInput, async (i, who) => done(await look().pickArt(i.slug, i.id, lookOpts(i.expectUpdatedAt, who, "pick art style"))));
const pickShell = action("games pick shell", pickLookInput, async (i, who) =>
  actorFor(who).kind === "agent" ? err("refused", "a game's shell is picked by its owner, never by an agent") : done(await look().pickShell(i.slug, i.id, lookOpts(i.expectUpdatedAt, who, "pick shell"))),
);
const readShell = action("games read shell", readShellInput, async (i): Promise<Result<ShellStyle>> => {
  const s = await serverGames().shell(i.slug, i.id);
  return s === undefined ? err("not-found", `${i.slug} has no shell ${i.id}`) : ok(s);
});
const keepTweak = action("games keep HUD tweak", saveTweakInput, async (i, who): Promise<Result<TweakDone>> => {
  const r = await look().saveTweak(i.slug, i.parentId, i.hud, lookOpts(i.expectUpdatedAt, who, "keep HUD tweak"));
  return r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length, id: r.value.id }) : r;
});
const dropTuned = action("games drop tuned HUD", dropHudInput, async (i, who) => done(await look().dropHud(i.slug, i.id, lookOpts(i.expectUpdatedAt, who, "drop tuned HUD"))));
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
export async function pickHudAction(input: PickLookInput): Promise<ActionResult<ActDone>> {
  return pickHud(input);
}
export async function pickArtAction(input: PickLookInput): Promise<ActionResult<ActDone>> {
  return pickArt(input);
}
export async function pickShellAction(input: PickLookInput): Promise<ActionResult<ActDone>> {
  return pickShell(input);
}
export async function readShellAction(input: ReadShellInput): Promise<ActionResult<ShellStyle>> {
  return readShell(input);
}
export async function saveTweakAction(input: SaveTweakInput): Promise<ActionResult<TweakDone>> {
  return keepTweak(input);
}
export async function dropHudAction(input: DropHudInput): Promise<ActionResult<ActDone>> {
  return dropTuned(input);
}
