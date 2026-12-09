import { err, ok, type Result } from "@gt/domain/errors";
import type { Game, ImageVariant, Location, Portrait, Role, Screen, Take } from "@gt/domain/game";

import { mutateGame } from "./store.ts";

const job = (act: string) => ({ by: { kind: "job", act } }) as const;

// WHAT A JOB LEAVES ON A GAME (spark game-engine E1-0): each landing is one mutateGame, the read and the write under the
// game's lock, as ./look.ts lands a look's draws. Before this the jobs read the game, then wrote it whole, so an owner's
// edit - or a parallel chunk's variant - landing between the two was lost. Each changes only its own part of the game as
// it is NOW, and answers what is held: a sheet or plate another chunk landed first wins, so every later draw is made
// against one reference. A screen, line, role or location gone since the draw is refused `not-found`; nothing is
// written, and the drawn blob stays in the store with its sha in the job's ledger.

/** The sha the role holds after the landing: this one, or the one that landed first. */
export async function landSheet(slug: string, roleId: string, sha: string): Promise<Result<string>> {
  let held = sha;
  const w = await mutateGame(slug, (g): Result<Game> => {
    const role = g.roles.find((r) => r.id === roleId);
    if (role === undefined) return err("not-found", `${slug} has no role ${roleId}`);
    held = role.sheetSha ?? sha;
    return ok({ ...g, roles: g.roles.map((r): Role => (r.id === roleId ? { ...r, sheetSha: held } : r)) });
  }, job("land sheet"));
  return w.ok ? ok(held) : w;
}

/** The portrait the role holds in that pose after the landing. One per pose: the new one replaces the old, except that a
 *  DRY stand-in never replaces a drawn one - a rehearsed redraw would cost the role its face. */
export async function landPortrait(slug: string, roleId: string, portrait: Portrait): Promise<Result<Portrait>> {
  let kept = portrait;
  const w = await mutateGame(slug, (g): Result<Game> => {
    const role = g.roles.find((r) => r.id === roleId);
    if (role === undefined) return err("not-found", `${slug} has no role ${roleId}`);
    const was = role.portraits ?? [];
    const same = was.find((p) => p.pose === portrait.pose);
    kept = same !== undefined && portrait.dry === true && same.dry !== true ? same : portrait;
    const portraits = same === undefined ? [...was, kept] : was.map((p) => (p.pose === portrait.pose ? kept : p));
    return ok({ ...g, roles: g.roles.map((r): Role => (r.id === roleId ? { ...r, portraits } : r)) });
  }, job("land portrait"));
  return w.ok ? ok(kept) : w;
}

/** The sha the location holds after the landing: this one, or the one that landed first. */
export async function landPlate(slug: string, locationId: string, sha: string): Promise<Result<string>> {
  let held = sha;
  const w = await mutateGame(slug, (g): Result<Game> => {
    const loc = g.locations.find((l) => l.id === locationId);
    if (loc === undefined) return err("not-found", `${slug} has no location ${locationId}`);
    held = loc.plateSha ?? sha;
    return ok({ ...g, locations: g.locations.map((l): Location => (l.id === locationId ? { ...l, plateSha: held } : l)) });
  }, job("land plate"));
  return w.ok ? ok(held) : w;
}

const onScreen = (slug: string, screenId: string, act: string, change: (s: Screen) => Result<Screen>): Promise<Result<unknown>> =>
  mutateGame(slug, (g): Result<Game> => {
    const s = g.screens.find((x) => x.id === screenId);
    if (s === undefined) return err("not-found", `${screenId} is no longer in ${slug}`);
    const next = change(s);
    return next.ok ? ok({ ...g, screens: g.screens.map((x) => (x.id === screenId ? next.value : x)) }) : next;
  }, job(act));

/** A variant appended to its screen; one already held under its id stays as it is. */
export function landVariant(slug: string, screenId: string, variant: ImageVariant): Promise<Result<unknown>> {
  return onScreen(slug, screenId, "land variant", (s) => {
    const held = s.image?.variants ?? [];
    return ok(held.some((v) => v.id === variant.id) ? s : { ...s, image: { ...s.image, variants: [...held, variant] } });
  });
}

/** A take appended to its line; one already held under its id stays as it is. */
export function landTake(slug: string, screenId: string, lineId: string, take: Take): Promise<Result<unknown>> {
  return onScreen(slug, screenId, "land take", (s) => {
    const line = s.lines.find((l) => l.id === lineId);
    if (line === undefined) return err("not-found", `${screenId}/${lineId} is no longer in ${slug}`);
    if (line.takes.some((t) => t.id === take.id)) return ok(s);
    return ok({ ...s, lines: s.lines.map((l) => (l.id === lineId ? { ...l, takes: [...l.takes, take] } : l)) });
  });
}
