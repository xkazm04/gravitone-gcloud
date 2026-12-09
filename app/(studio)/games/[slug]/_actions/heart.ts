"use server";

// THE OWNER WRITES HER HEART (spark dating-sim WP-E): from the room's Heart desk, the courted role's heart (wants, values,
// dislikes, secrets), the world live scenes are written in, and - from the Rules desk, when heart is switched on - the
// hidden-value flags every role with a heart lacks. Each one mutateGame under the game's lock, read through the game door
// (./heartInputs.ts holds the pure halves). The agent writes the same keys through `gt_games write`; the later write is
// what holds, as with the rules (./rules.ts). Refused to an agent here, on the fixture side, and on a read-only game in the
// store's words. Nothing here spends.
import { err, ok, type Result } from "@gt/domain/errors";

import { mutateGame, type Saved } from "../../../../../lib/games/store.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { Principal } from "../../../../../lib/principal.ts";
import { SIDE } from "../../_port/port.ts";
import { heartFlagsInput, roleHeartInput, withHeartFlags, withRoleHeart, withWorld, worldInput, type HeartFlagsInput, type RoleHeartInput, type WorldInput } from "./heartInputs.ts";
import { actorFor, type ActDone } from "./inputs.ts";

function refusal(who: Principal): Result<never> | undefined {
  if (actorFor(who).kind === "agent") return err("refused", "the heart desk's writes are the owner's; an agent writes them through gt_games write");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  return undefined;
}

const done = (r: Result<Saved>): Result<ActDone> => (r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length }) : r);
const opts = (expectUpdatedAt: string | undefined) => (expectUpdatedAt === undefined ? {} : { expectUpdatedAt });

const roleHeart = action("games role heart", roleHeartInput, async (i, who): Promise<Result<ActDone>> => {
  const no = refusal(who);
  if (no !== undefined) return no;
  const r = await mutateGame(i.slug, (g) => {
    const next = withRoleHeart(g, i.roleId, i.heart);
    return next === undefined ? err("not-found", `${i.slug} has no role ${i.roleId}`) : ok(next);
  }, opts(i.expectUpdatedAt));
  return done(r);
});

const world = action("games world", worldInput, async (i, who): Promise<Result<ActDone>> => {
  const no = refusal(who);
  if (no !== undefined) return no;
  return done(await mutateGame(i.slug, (g) => ok(withWorld(g, i.world)), opts(i.expectUpdatedAt)));
});

const flags = action("games heart flags", heartFlagsInput, async (i, who): Promise<Result<ActDone>> => {
  const no = refusal(who);
  if (no !== undefined) return no;
  return done(
    await mutateGame(i.slug, (g) => (g.mechanics?.heart === undefined ? err("refused", `${i.slug} has heart switched off`) : ok(withHeartFlags(g))), opts(i.expectUpdatedAt)),
  );
});

export async function roleHeartAction(input: RoleHeartInput): Promise<ActionResult<ActDone>> {
  return roleHeart(input);
}
export async function worldAction(input: WorldInput): Promise<ActionResult<ActDone>> {
  return world(input);
}
export async function heartFlagsAction(input: HeartFlagsInput): Promise<ActionResult<ActDone>> {
  return flags(input);
}
