import { err, ok, type Result } from "./errors.ts";
import { GAME_MAX, type Game } from "./game.ts";
import { HUD_TUNED, type ArtStyle, type GameLook, type HudOrnament, type HudOrnamentSlot, type HudStyle } from "./gameLook.ts";

// WHAT THE OWNER'S LOOK ACTS DO TO A GAME (spark games S3 WP-L1), pure: the store's acts (lib/games/look.ts, under
// the game's lock, through the door) and the room's optimistic draw of the same act (the room shows the answer before
// the store gives it, and reverts on a refusal) run these, so the two cannot drift.
//
// A TWEAK IS A NEW HUD. Keeping the owner's tweak of a proposal adds a HudStyle naming the proposal as its `parent`
// ("Rain-soaked placard · tuned", origin "owner") at the end of the list (the channels' numbers hold), and picks it; the proposal
// is never rewritten, so the agent's version stays one arm away. Keeping a tweak of a tuned HUD rewrites that tuned
// HUD in place (it is the owner's own). Dropping takes only a tuned HUD; a proposal is never deleted, and a dropped
// pick falls back to its parent. A pick naming nothing the look holds is refused: a dangling pick is never written.

const withLook = (g: Game, l: GameLook): Game => ({ ...g, look: l });

/** Whether the game holds a look of its own: a proposal of either kind. Until it does, the room shows stand-ins
 *  (app/(studio)/games/_port/look.ts) and a first act writes them down. */
export const holdsLook = (g: Game): boolean => (g.look?.hud?.length ?? 0) > 0 || (g.look?.art?.length ?? 0) > 0;

/** Picks one HUD (or none). An id the look does not hold is refused: a dangling pick is never written. */
export function pickHudIn(g: Game, l: GameLook, id: string | null): Result<Game> {
  const { pickedHud: _p, ...rest } = l;
  if (id === null) return ok(withLook(g, rest));
  if (!(l.hud ?? []).some((h) => h.id === id)) return err("not-found", `${g.slug} has no HUD style ${id}`);
  return ok(withLook(g, { ...rest, pickedHud: id }));
}

export function pickArtIn(g: Game, l: GameLook, id: string | null): Result<Game> {
  const { pickedArt: _p, ...rest } = l;
  if (id === null) return ok(withLook(g, rest));
  if (!(l.art ?? []).some((a) => a.id === id)) return err("not-found", `${g.slug} has no art style ${id}`);
  return ok(withLook(g, { ...rest, pickedArt: id }));
}

/** Picks one shell, or none: the engine's plain one. */
export function pickShellIn(g: Game, l: GameLook, id: string | null): Result<Game> {
  const { pickedShell: _p, ...rest } = l;
  if (id === null) return ok(withLook(g, rest));
  if (!(l.shell ?? []).some((s) => s.id === id)) return err("not-found", `${g.slug} has no shell ${id}`);
  return ok(withLook(g, { ...rest, pickedShell: id }));
}

/** An id beside the ones held: `<parent>-tuned`, then `-tuned-2`, ... */
function tunedId(parent: string, taken: ReadonlySet<string>): string {
  const base = `${parent.slice(0, 64 - "-tuned-99".length)}-tuned`;
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

const tunedName = (name: string): string => `${name.slice(0, GAME_MAX.title - HUD_TUNED.length).trimEnd()}${HUD_TUNED}`;

/**
 * The owner's tweak of `parentId` kept, and picked. Of a proposal: a new HUD (its parent the proposal, its name the
 * proposal's "· tuned"). Of a tuned HUD: that HUD rewritten in place, its id, name and parent kept.
 */
export function saveTweakIn(g: Game, l: GameLook, parentId: string, tweak: HudStyle): Result<{ readonly game: Game; readonly id: string }> {
  const hud = l.hud ?? [];
  const from = hud.find((h) => h.id === parentId);
  if (from === undefined) return err("not-found", `${g.slug} has no HUD style ${parentId}`);
  // A tweak moves parameters; ornaments are drawn (WP-L3), so they come from the HUD held, never from the tweak.
  const { id: _i, name: _n, parent: _p, origin: _o, round: _r, ornaments: _drawn, ...tuned } = tweak;
  const body = { ...tuned, ...(from.ornaments === undefined ? {} : { ornaments: from.ornaments }) };
  if (from.parent !== undefined) {
    const next: HudStyle = { ...body, id: from.id, name: from.name, origin: "owner", parent: from.parent };
    return ok({ game: withLook(g, { ...l, hud: hud.map((h) => (h.id === from.id ? next : h)), pickedHud: from.id }), id: from.id });
  }
  const id = tunedId(from.id, new Set(hud.map((h) => h.id)));
  const next: HudStyle = { ...body, id, name: tunedName(from.name), origin: "owner", parent: from.id };
  return ok({ game: withLook(g, { ...l, hud: [...hud, next], pickedHud: id }), id });
}

/** A tuned HUD dropped; a proposal is refused. A dropped pick falls back to the parent. */
export function dropHudIn(g: Game, l: GameLook, id: string): Result<Game> {
  const hud = l.hud ?? [];
  const h = hud.find((x) => x.id === id);
  if (h === undefined) return err("not-found", `${g.slug} has no HUD style ${id}`);
  if (h.parent === undefined) return err("refused", `${h.name} is the agent's proposal; a proposal is never dropped, only a tuned copy`);
  return ok(withLook(g, { ...l, hud: hud.filter((x) => x.id !== id), ...(l.pickedHud === id ? { pickedHud: h.parent } : {}) }));
}

/* ── What a drawing job leaves (WP-L3) ────────────────────────────────────── */

/** A sample landed on an art style: its screen and blob, `dry` when a DRY run's stand-in. Never a screen's picture. An
 *  art style the look no longer holds is refused `not-found` (the job says so; the blob stays in the store). */
export function landSampleIn(g: Game, l: GameLook, artId: string, sample: { readonly screenId?: string | undefined; readonly sha: string; readonly dry: boolean }): Result<Game> {
  const art = l.art ?? [];
  if (!art.some((a) => a.id === artId)) return err("not-found", `${g.slug} no longer holds the art style ${artId}`);
  const next = art.map((a): ArtStyle => {
    if (a.id !== artId) return a;
    // A sample drawn from the concept (a game with no screen yet, WP-L4) names no screen.
    const { sampleDry: _d, sampleScreenId: _s, ...rest } = a;
    return { ...rest, ...(sample.screenId === undefined ? {} : { sampleScreenId: sample.screenId }), sampleSha: sample.sha, ...(sample.dry ? { sampleDry: true as const } : {}) };
  });
  return ok(withLook(g, { ...l, art: next }));
}

/** One ornament landed on a HUD (a proposal or a tuned copy: each holds its own). A HUD no longer held: `not-found`. */
export function landOrnamentIn(g: Game, l: GameLook, hudId: string, slot: HudOrnamentSlot, ornament: HudOrnament): Result<Game> {
  const hud = l.hud ?? [];
  if (!hud.some((h) => h.id === hudId)) return err("not-found", `${g.slug} no longer holds the HUD style ${hudId}`);
  return ok(withLook(g, { ...l, hud: hud.map((h): HudStyle => (h.id === hudId ? { ...h, ornaments: { ...h.ornaments, [slot]: ornament } } : h)) }));
}
