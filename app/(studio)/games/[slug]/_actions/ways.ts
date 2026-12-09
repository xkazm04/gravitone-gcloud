"use server";

// THE OWNER'S PEN ON A WAY (tiger C4): one edit of a way on or of a line's condition kept, its as-if check, and pen marks handed
// back. Server Actions through the one action core, each write one lib/games/ways.ts call. None spends. The writes are the
// owner's alone, as staging is (./staging.ts): an act-scope token is refused, since what is kept here is what no agent may
// move afterwards. The as-if check reads the game as its file reads now and writes nothing, so the fixture side answers it too.
//
// The inputs are read here (a "use server" file exports only async functions, so they stay module-private); a condition is
// read by the game's own door (@gt/domain/game.schema exprSchema), and whether the picker may say it is lib/games/ways.ts's.
import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import { ASSIGN_OPS, GAME_MAX, type Game } from "@gt/domain/game";
import { exprSchema, GAME_SLUG_RE } from "@gt/domain/game.schema";
import type { WayEdit } from "@gt/domain/gameWays";

import { readGameNow } from "../../../../../lib/games/jobs.ts";
import type { Saved } from "../../../../../lib/games/store.ts";
import { asIfWay, editWay, handBackPen, type AsIf } from "../../../../../lib/games/ways.ts";
import type { Principal } from "../../../../../lib/principal.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { serverGames, SIDE } from "../../_port/port.ts";
import { actorFor, type ActDone } from "./inputs.ts";

const slug = z.string().regex(GAME_SLUG_RE);
const screenId = z.string().regex(/^s-[0-9]{1,5}$/);
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const assign = z.strictObject({ flag: id, op: z.enum(ASSIGN_OPS), value: z.union([z.boolean(), z.number().finite(), z.string().max(64)]) });
const sets = z.array(assign).max(8);
const label = z.string().trim().min(1).max(GAME_MAX.choice);
const patch = z
  .strictObject({
    label: label.optional(),
    to: screenId.optional(),
    when: exprSchema.nullable().optional(),
    sets: sets.nullable().optional(),
    once: z.boolean().optional(),
    closed: z.enum(["hide", "lock"]).nullable().optional(),
    closedNote: z.string().trim().max(GAME_MAX.closedNote).nullable().optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), "an edit of a way names a field");
const edit = z.discriminatedUnion("act", [
  z.strictObject({ act: z.literal("set"), screenId, wayId: id, patch }),
  z.strictObject({ act: z.literal("add"), screenId, way: z.strictObject({ id: id.optional(), label, to: screenId, when: exprSchema.optional(), sets: sets.optional(), once: z.boolean().optional() }) }),
  z.strictObject({ act: z.literal("drop"), screenId, wayId: id }),
  z.strictObject({ act: z.literal("lineWhen"), screenId, lineId: id, when: exprSchema.nullable() }),
  z.strictObject({ act: z.literal("addLine"), screenId, line: z.strictObject({ id: id.optional(), roleId: id, text: z.string().trim().min(1).max(GAME_MAX.line), direction: z.string().trim().max(GAME_MAX.direction).optional(), when: exprSchema.optional() }) }),
  z.strictObject({ act: z.literal("split"), screenId, wayId: id }),
]);
const penKey = z.string().regex(/^(line|way)\/s-[0-9]{1,5}\/[a-z0-9][a-z0-9_-]{0,63}\/[a-zA-Z]+$/);

const wayInput = z.strictObject({ slug, edit, expectUpdatedAt: z.string().max(60).optional() });
const asIfInput = z.strictObject({ slug, edit });
const penBackInput = z.strictObject({ slug, keys: z.array(penKey).min(1).max(16) });

// The edit as the domain spells it (readonly); the action core reads it through the schemas above all the same.
export type WayInput = { readonly slug: string; readonly edit: WayEdit; readonly expectUpdatedAt?: string };
export type AsIfInput = { readonly slug: string; readonly edit: WayEdit };
export type PenBackInput = z.input<typeof penBackInput>;
/** A kept edit answers the id of the way, line or screen it made. */
export type WayDoneWire = ActDone & { readonly made?: string };

async function owners<T extends Saved>(who: Principal, act: () => Promise<Result<T>>): Promise<Result<T>> {
  if (actorFor(who).kind === "agent") return err("refused", "a way kept here is the owner's; an agent writes ways through gt_games write");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  return act();
}

const keep = action("games keep way edit", wayInput, async (i, who): Promise<Result<WayDoneWire>> => {
  const r = await owners(who, () => editWay(i.slug, i.edit as WayEdit, i.expectUpdatedAt === undefined ? {} : { expectUpdatedAt: i.expectUpdatedAt }));
  return r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length, ...(r.value.made === undefined ? {} : { made: r.value.made }) }) : r;
});

const back = action("games hand back pen", penBackInput, async (i, who): Promise<Result<ActDone>> => {
  const r = await owners(who, () => handBackPen(i.slug, i.keys));
  return r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length }) : r;
});

const asIf = action("games way as-if", asIfInput, async (i): Promise<Result<AsIf>> => {
  // The fixture universe's game is played as it is; the real one as its file reads now, not as the room last read it.
  const g: Result<Game> = SIDE === "fixture" ? await serverGames().room(i.slug).then((v) => (v === undefined ? err("not-found", `${i.slug} is not a game`) : ok(v.game))) : readGameNow(i.slug);
  return g.ok ? asIfWay(g.value, i.edit as WayEdit) : g;
});

export async function keepWayAction(input: WayInput): Promise<ActionResult<WayDoneWire>> {
  return keep(input as z.input<typeof wayInput>);
}
export async function handBackPenAction(input: PenBackInput): Promise<ActionResult<ActDone>> {
  return back(input);
}
export async function wayAsIfAction(input: AsIfInput): Promise<ActionResult<AsIf>> {
  return asIf(input as z.input<typeof asIfInput>);
}
