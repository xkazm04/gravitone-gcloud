"use server";

// THE OWNER KEEPS WHAT THE STORY PROMISES (tiger L1): a draft the agent proposed, kept by id, or a candidate the search or a
// pin suggested (@gt/domain/gamePromise promiseCandidates), kept on one press - through the same door rule as the agent's
// draft (lib/games/promises.ts: its walk must break it on the game as written). And the drop of either. The owner's alone:
// an act-scope token is refused, since a promise the agent kept is one nobody made. A read-only game refuses in the store's
// words.
import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import { GAME_SLUG_RE } from "@gt/domain/game";

import { dropPromise, keepPromise } from "../../../../../lib/games/promises.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { SIDE } from "../../_port/port.ts";
import { actorFor } from "./inputs.ts";

const slug = z.string().regex(GAME_SLUG_RE);
const draft = z
  .object({ says: z.string().min(1).max(160), holds: z.record(z.string(), z.unknown()), from: z.object({ picks: z.array(z.string()).max(500), fails: z.array(z.number().int()).max(500).optional() }).strict(), id: z.string().max(64).optional() })
  .strict();
const keepInput = z.union([z.object({ slug, id: z.string().min(1).max(64) }).strict(), z.object({ slug, draft }).strict()]);
const dropInput = z.object({ slug, id: z.string().min(1).max(64) }).strict();

export type KeepPromiseInput = z.input<typeof keepInput>;
export type DropPromiseInput = z.input<typeof dropInput>;

const OWNER = (act: string) => ({ by: { kind: "owner", act } }) as const;
const ownerOnly = (kind: string): Result<true> => {
  if (kind === "agent") return err("refused", "a promise is kept or dropped by the owner; an agent proposes one instead");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  return ok(true);
};

const keep = action("games keep promise", keepInput, async (i, who): Promise<Result<string>> => {
  const may = ownerOnly(actorFor(who).kind);
  if (!may.ok) return may;
  const d = "draft" in i ? i.draft : undefined;
  const what =
    d === undefined
      ? { id: "id" in i ? i.id : "" }
      : { draft: { says: d.says, holds: d.holds as never, from: d.from.fails === undefined ? { picks: d.from.picks } : { picks: d.from.picks, fails: d.from.fails }, ...(d.id === undefined ? {} : { id: d.id }) } };
  const r = await keepPromise(i.slug, what, OWNER("keep promise"));
  return r.ok ? ok(r.value.id) : r;
});

const drop = action("games drop promise", dropInput, async (i, who): Promise<Result<string>> => {
  const may = ownerOnly(actorFor(who).kind);
  if (!may.ok) return may;
  const r = await dropPromise(i.slug, i.id, OWNER("drop promise"));
  return r.ok ? ok(i.id) : r;
});

export async function keepPromiseAction(input: KeepPromiseInput): Promise<ActionResult<string>> {
  return keep(input);
}

export async function dropPromiseAction(input: DropPromiseInput): Promise<ActionResult<string>> {
  return drop(input);
}
