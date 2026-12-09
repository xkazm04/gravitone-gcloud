"use server";

// THE OWNER SETS THE RULES (spark game-mechanics WP-5): which of the registry's mechanics a game plays, and how each is tuned
// (@gt/domain/gameMechanics), from the room's Rules desk. One Server Action through the one action core, one
// lib/games/rules.ts write. It spends nothing. The owner's alone, as the staging is (./staging.ts): an act-scope token is
// refused here, and an agent proposes mechanics through `gt_games write`. A read-only game refuses in the store's words.
import type { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";

import { setMechanics } from "../../../../../lib/games/rules.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { SIDE } from "../../_port/port.ts";
import { actorFor, setMechanicsInput, type ActDone, type SetMechanicsInput } from "./inputs.ts";

const set = action("games set mechanics", setMechanicsInput, async (i, who): Promise<Result<ActDone>> => {
  if (actorFor(who).kind === "agent") return err("refused", "the rules set here are the owner's; an agent proposes mechanics through gt_games write");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  const change = "mechanics" in i ? { mechanics: i.mechanics } : { patch: i.patch };
  const r = await setMechanics(i.slug, change, { by: { kind: "owner", act: "set mechanics" }, ...(i.expectUpdatedAt === undefined ? {} : { expectUpdatedAt: i.expectUpdatedAt }) });
  return r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length }) : r;
});

export async function setMechanicsAction(input: SetMechanicsInput): Promise<ActionResult<ActDone>> {
  // The registry's types are readonly and the schema's input mutable; the action core reads the input through the schema.
  return set(input as z.input<typeof setMechanicsInput>);
}
