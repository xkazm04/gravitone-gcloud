import { GAME_MAX, NARRATOR, type Game } from "./game.ts";
import { STAGING_MAX } from "./gameStaging.ts";

// BUDGETS AND REFERENCES, for ./gameValidate.ts. The door (./game.schema.ts) refuses most over-budget text on the
// way in; this covers a game built in memory (a fixture, a proposal being merged) before it reaches the door, and
// the references the door cannot see: a speaker or a place named by id that the game does not hold.

// Spelled locally, not imported from ./gameValidate.ts (an import cycle); each kind is a member of FINDING_KINDS.
type Hit = { readonly kind: "over-budget" | "unknown-role" | "unknown-location"; readonly screenId?: string; readonly at?: string; readonly message: string };
type Emit = (screen: number, f: Hit) => void;

function over(emit: Emit, screen: number, screenId: string | undefined, what: string, at: string | undefined, length: number, max: number, unit = "characters"): void {
  if (length <= max) return;
  emit(screen, {
    kind: "over-budget",
    ...(screenId === undefined ? {} : { screenId }),
    ...(at === undefined ? {} : { at }),
    message: `${what} runs ${length} ${unit}, past ${max}.`,
  });
}

function gameText(g: Game, emit: Emit): void {
  over(emit, -1, undefined, "The game's title", undefined, g.title.length, GAME_MAX.title);
  over(emit, -1, undefined, "The game", undefined, g.screens.length, GAME_MAX.screens, "screens");
  over(emit, -1, undefined, "The game", undefined, g.flags.length, GAME_MAX.flags, "flags");
  over(emit, -1, undefined, "The game", undefined, g.tracks?.length ?? 0, STAGING_MAX.tracks, "tracks");
  over(emit, -1, undefined, "The game", undefined, g.tests?.length ?? 0, GAME_MAX.tests, "saved walks");
  for (const t of g.tracks ?? []) over(emit, -1, undefined, `Track \`${t.id}\`'s name`, t.id, t.name.length, GAME_MAX.title);
  for (const t of g.tests ?? []) over(emit, -1, undefined, `The saved walk \`${t.id}\`'s name`, t.id, t.name.length, GAME_MAX.title);
  for (const c of g.concepts) {
    over(emit, -1, undefined, `Concept \`${c.id}\`'s title`, c.id, c.title.length, GAME_MAX.title);
    over(emit, -1, undefined, `Concept \`${c.id}\`'s premise`, c.id, c.premise.length, GAME_MAX.premise);
    over(emit, -1, undefined, `Concept \`${c.id}\`'s look`, c.id, c.look.length, GAME_MAX.look);
    for (const r of c.roles) {
      over(emit, -1, undefined, `Concept \`${c.id}\`'s role name "${r.name.slice(0, 24)}"`, c.id, r.name.length, GAME_MAX.title);
      over(emit, -1, undefined, `Concept \`${c.id}\`'s card for ${r.name.slice(0, 24)}`, c.id, r.card.length, GAME_MAX.card);
    }
  }
  for (const r of g.roles) {
    over(emit, -1, undefined, `Role \`${r.id}\`'s name`, r.id, r.name.length, GAME_MAX.title);
    over(emit, -1, undefined, `Role \`${r.id}\`'s card`, r.id, r.card.length, GAME_MAX.card);
  }
  for (const l of g.locations) {
    over(emit, -1, undefined, `Location \`${l.id}\`'s name`, l.id, l.name.length, GAME_MAX.title);
    over(emit, -1, undefined, `Location \`${l.id}\`'s card`, l.id, l.card.length, GAME_MAX.card);
  }
}

export function textFindings(g: Game, emit: Emit): void {
  gameText(g, emit);
  const roles = new Set(g.roles.map((r) => r.id));
  const places = new Set(g.locations.map((l) => l.id));
  const known = (id: string): boolean => id === NARRATOR || roles.has(id);
  g.screens.forEach((s, i) => {
    const id = s.id;
    over(emit, i, id, `${id}'s title`, undefined, s.title.length, GAME_MAX.title);
    over(emit, i, id, `What happens on ${id}`, undefined, s.happens.length, GAME_MAX.happens);
    over(emit, i, id, id, undefined, s.lines.length, GAME_MAX.linesPerScreen, "lines");
    over(emit, i, id, id, undefined, s.choices.length, GAME_MAX.choicesPerScreen, "choices");
    over(emit, i, id, id, undefined, s.next?.length ?? 0, GAME_MAX.routes, "routes");
    if (s.ending !== undefined) over(emit, i, id, `The ending on ${id}`, undefined, s.ending.name.length, GAME_MAX.title);
    if (s.image !== undefined) over(emit, i, id, `The picture on ${id}`, undefined, s.image.variants.length, GAME_MAX.variants, "variants");
    for (const c of s.choices) {
      over(emit, i, id, `Choice \`${c.id}\` on ${id}`, c.id, c.label.length, GAME_MAX.choice);
      if (c.closedNote !== undefined) over(emit, i, id, `The closed note of choice \`${c.id}\` on ${id}`, c.id, c.closedNote.length, GAME_MAX.closedNote);
    }
    for (const l of s.lines) {
      over(emit, i, id, `Line \`${l.id}\` on ${id}`, l.id, l.text.length, GAME_MAX.line);
      if (l.direction !== undefined) over(emit, i, id, `The direction of line \`${l.id}\` on ${id}`, l.id, l.direction.length, GAME_MAX.direction);
    }
    for (const r of s.roleIds)
      if (!known(r)) emit(i, { kind: "unknown-role", screenId: id, at: r, message: `${id} puts \`${r}\` on screen, and the game has no such role.` });
    for (const l of s.lines)
      if (!known(l.roleId)) emit(i, { kind: "unknown-role", screenId: id, at: l.id, message: `Line \`${l.id}\` on ${id} is spoken by \`${l.roleId}\`, and the game has no such role.` });
    if (!places.has(s.locationId))
      emit(i, { kind: "unknown-location", screenId: id, at: s.locationId, message: `${id} is set in \`${s.locationId}\`, and the game has no such location.` });
  });
}
