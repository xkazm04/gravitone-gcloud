import "server-only";

import { err, ok, type Result } from "@gt/domain/errors";
import { PROMISE_MAX, type Game, type GamePromise } from "@gt/domain/game";
import { promiseSchema } from "@gt/domain/game.schema";
import { breaksAt } from "@gt/domain/gamePromise";

import { mutateGame, type MutateOptions, type Saved } from "./store.ts";

// WHAT THE STORY PROMISES, KEPT (tiger L1). The agent drafts a promise (gt_games propose_promise) and the owner keeps it or
// drops it in the room; a promise the owner draws from a reading or a pin is kept on the press. Both go through ONE door
// rule (@gt/domain/gamePromise breaksAt): the walk the promise names must break it on the game as written now. So a draft
// aimed at the wrong condition, a misspelt choice or a promise that holds already is refused with the reason, and only a
// promise that names a real hole in the story reaches the owner. Keeping a draft later re-plays nothing: the owner keeps
// what it says, whether or not the hole was fixed in between; the check then proves it over every state.

export type PromiseDraft = Omit<GamePromise, "id" | "kept"> & { readonly id?: string };

const freeId = (held: readonly GamePromise[], want: string): string => {
  const ids = new Set(held.map((p) => p.id));
  if (!ids.has(want)) return want;
  for (let k = 2; ; k += 1) if (!ids.has(`${want.slice(0, 60)}-${k}`)) return `${want.slice(0, 60)}-${k}`;
};

/** A draft through the door: parsed, aimed at a hole its walk breaks, and given a free id. */
function admit(g: Game, raw: PromiseDraft, kept: boolean): Result<GamePromise> {
  const held = g.promises ?? [];
  if (held.length >= PROMISE_MAX.promises) return err("refused", `${g.slug} holds ${PROMISE_MAX.promises} promises, the most a game may; drop one first`);
  const id = freeId(held, raw.id ?? `p-${raw.holds.screen}-${raw.holds.kind}`);
  const parsed = promiseSchema.safeParse({ ...raw, id, ...(kept ? { kept: true } : {}) });
  if (!parsed.success) return err("invalid", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const p = parsed.data as GamePromise;
  const same = held.find((x) => JSON.stringify(x.holds) === JSON.stringify(p.holds));
  if (same !== undefined) return err("conflict", `${g.slug} holds this promise already: ${same.id}`);
  const why = breaksAt(g, p);
  return why === undefined ? ok(p) : err("refused", `the walk it names does not break it on ${g.slug} as written: ${why}`);
}

/** The agent's draft, written unkept for the owner. */
export async function proposePromise(slug: string, draft: PromiseDraft, o: MutateOptions = {}): Promise<Result<Saved & { readonly id: string }>> {
  let id = "";
  const w = await mutateGame(
    slug,
    (g): Result<Game> => {
      const p = admit(g, draft, false);
      if (!p.ok) return p;
      id = p.value.id;
      return ok({ ...g, promises: [...(g.promises ?? []), p.value] });
    },
    o,
  );
  return w.ok ? ok({ ...w.value, id }) : w;
}

/** The owner's keep: a draft the game holds by id, or a new one (a candidate from a reading or a pin), kept at once. */
export async function keepPromise(slug: string, what: { readonly id: string } | { readonly draft: PromiseDraft }, o: MutateOptions = {}): Promise<Result<Saved & { readonly id: string }>> {
  let id = "";
  const w = await mutateGame(
    slug,
    (g): Result<Game> => {
      const held = g.promises ?? [];
      if ("id" in what) {
        const p = held.find((x) => x.id === what.id);
        if (p === undefined) return err("not-found", `${slug} holds no promise ${what.id}`);
        id = p.id;
        return ok({ ...g, promises: held.map((x) => (x.id === p.id ? { ...x, kept: true as const } : x)) });
      }
      const p = admit(g, what.draft, true);
      if (!p.ok) return p;
      id = p.value.id;
      return ok({ ...g, promises: [...held, p.value] });
    },
    o,
  );
  return w.ok ? ok({ ...w.value, id }) : w;
}

/** The owner's drop of a promise, kept or drafted. */
export function dropPromise(slug: string, id: string, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g): Result<Game> => {
      const held = g.promises ?? [];
      if (!held.some((p) => p.id === id)) return err("not-found", `${slug} holds no promise ${id}`);
      const rest = held.filter((p) => p.id !== id);
      const { promises: _, ...bare } = g;
      return ok(rest.length === 0 ? bare : { ...g, promises: rest });
    },
    o,
  );
}

/** The kept promises in a line each, for the agent after every write: what the owner holds the story to. */
export const keptPromises = (g: Pick<Game, "promises">): readonly { readonly id: string; readonly says: string }[] =>
  (g.promises ?? []).flatMap((p) => (p.kept === true ? [{ id: p.id, says: p.says }] : []));
