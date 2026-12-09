import { err, ok, type Result } from "@gt/domain/errors";
import { GAME_MAX, NARRATOR, type Game, type GameTest } from "@gt/domain/game";
import { hasSpot, spotKey, withStaged, type StagingSpot } from "@gt/domain/gameOwned";
import { playTest } from "@gt/domain/gameExplore";
import { NO_MUSIC, type TrackKind } from "@gt/domain/gameStaging";

import { mutateGame, type MutateOptions, type Saved } from "./store.ts";

// THE OWNER STAGES A GAME (spark game-engine WP-E): one field of a screen, a line or a location set, cleared or handed back, and
// a walk kept or dropped. Each is one `mutateGame`. Setting and clearing MARK the field as the owner's (./owned.ts), so no
// later rewrite moves it; handing it back lifts the mark and leaves the value. Nothing here spends.
//
// An act names one field, so two acts on two fields never undo each other and none is made against a stamp: an act staged
// by keyboard, screen after screen, would only conflict with itself.

const named = (p: StagingSpot): string => (p.on === "line" ? `${p.screenId}/${p.id}` : p.on === "location" ? `location ${p.id}` : p.id);

/** The kind of track a field plays; undefined for a field that names none. */
const soundOf = (p: StagingSpot): TrackKind | undefined => (p.field === "music" || p.field === "sfx" ? p.field : undefined);

/** What the door cannot say: the track is one the game carries, of the kind the field plays, and a pose has a face. */
function refusal(g: Game, p: StagingSpot, value: string): string | undefined {
  const kind = soundOf(p);
  if (kind !== undefined && !(value === NO_MUSIC && p.on === "screen" && p.field === "music")) {
    const t = g.tracks?.find((x) => x.id === value);
    if (t === undefined) return `${g.slug} has no track ${value}`;
    if (t.kind !== kind) return `${value} is a ${t.kind} track; ${named(p)} plays ${kind} there`;
  }
  const speaker = p.on === "line" && p.field === "pose" ? g.screens.find((s) => s.id === p.screenId)?.lines.find((l) => l.id === p.id)?.roleId : undefined;
  return speaker === NARRATOR ? `${named(p)} is the narrator's, who has no portrait` : undefined;
}

/** The owner's value for one field, or null for none of its own; either way the field is the owner's from now on. */
export function stage(slug: string, p: StagingSpot, value: string | null, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g): Result<Game> => {
      if (!hasSpot(g, p)) return err("not-found", `${slug} has no ${named(p)}`);
      const no = value === null ? undefined : refusal(g, p, value);
      return no === undefined ? ok(withStaged(g, p, value ?? undefined)) : err("refused", no);
    },
    { ...o, own: { mark: [spotKey(p)] } },
  );
}

/** The field goes back to the agent, holding what it holds. */
export function handBack(slug: string, p: StagingSpot, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(slug, (g): Result<Game> => (hasSpot(g, p) ? ok(g) : err("not-found", `${slug} has no ${named(p)}`)), { ...o, own: { lift: [spotKey(p)] } });
}

/* ── the walks ───────────────────────────────────────────────────────────── */

export type WalkInput = { readonly name: string; readonly picks: readonly string[]; readonly screenId: string };

function freeId(held: readonly GameTest[]): string {
  const taken = new Set(held.map((t) => t.id));
  let n = held.length + 1;
  while (taken.has(`walk-${n}`)) n += 1;
  return `walk-${n}`;
}

/** A walk played in the room joins the game's saved ones. It must hold as it is kept: one whose flags were turned by hand, or
 *  that began in the middle, is no way a player can go. */
export async function keepWalk(slug: string, i: WalkInput, o: MutateOptions = {}): Promise<Result<Saved & { readonly id: string }>> {
  let id = "";
  const w = await mutateGame(
    slug,
    (g): Result<Game> => {
      const held = g.tests ?? [];
      if (held.length >= GAME_MAX.tests) return err("refused", `${slug} keeps ${GAME_MAX.tests} walks, the most a game may; drop one first`);
      const same = held.find((t) => t.expect.screen === i.screenId && t.expect.flags === undefined && t.picks.join(" ") === i.picks.join(" "));
      if (same !== undefined) return err("conflict", `${slug} keeps this walk already: ${same.name}`);
      id = freeId(held);
      const t: GameTest = { id, name: i.name, picks: i.picks, expect: { screen: i.screenId } };
      const r = playTest(g, t);
      if (!r.pass) return err("refused", `played from the start, these picks end on ${r.screenId ?? "no screen"}, not ${i.screenId}`);
      return ok({ ...g, tests: [...held, t] });
    },
    o,
  );
  return w.ok ? ok({ ...w.value, id }) : w;
}

export function dropWalk(slug: string, id: string, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g): Result<Game> => {
      const rest = (g.tests ?? []).filter((t) => t.id !== id);
      if (rest.length === (g.tests ?? []).length) return err("not-found", `${slug} keeps no walk ${id}`);
      const { tests: _t, ...bare } = g;
      return ok(rest.length === 0 ? bare : { ...bare, tests: rest });
    },
    o,
  );
}
