import type { Game, Line, Location, Role, Screen } from "@gt/domain/game";
import type { GameLook } from "@gt/domain/gameLook";
import { hereOf, type Step } from "@gt/domain/gamePlay";
import { linesAt, type Play } from "@gt/domain/gameRun";

// WHAT THE PLAYER READS OF A GAME (spark game-engine WP-B2): a whole Game fits, and so does the cut a web build ships (E2) -
// no prompts, concepts, proposals or unpicked pictures are named here, so none has to be sent.

export type PlayerScreen = Pick<Screen, "id" | "title" | "locationId" | "lines" | "choices" | "ending" | "image" | "sets" | "next" | "timer" | "staging" | "live" | "landmark" | "ask">;
export type PlayerGame = Pick<Game, "slug" | "title" | "updatedAt" | "flags" | "start" | "tracks" | "mechanics"> & {
  readonly screens: readonly PlayerScreen[];
  readonly roles: readonly Pick<Role, "id" | "name" | "portraits">[];
  readonly locations: readonly Pick<Location, "id" | "name" | "music" | "weather" | "plateSha">[];
  readonly look?: Pick<GameLook, "title">;
};

export const screenOf = (g: PlayerGame, id: string | undefined): PlayerScreen | undefined => (id === undefined ? undefined : g.screens.find((s) => s.id === id));

/** The screen whose picture the title page wears. */
export const coverOf = (g: PlayerGame): PlayerScreen | undefined => screenOf(g, g.look?.title?.screenId) ?? screenOf(g, g.start);

/** Where a play stands: its step, its screen, the lines spoken there, and the one up (absent = all are read). */
export type Standing = { readonly step: Step; readonly screen: PlayerScreen; readonly lines: readonly Line[]; readonly line?: Line };

export function standing(g: PlayerGame, p: Play | undefined): Standing | undefined {
  const step = p === undefined ? undefined : hereOf(p.walk);
  const screen = screenOf(g, step?.screen);
  if (p === undefined || step === undefined || screen === undefined) return undefined;
  const lines = linesAt(screen, step);
  const line = lines[p.line];
  return { step, screen, lines, ...(line === undefined ? {} : { line }) };
}

/** Who says a line; the narrator and a role the game lacks have no name. */
export const speakerOf = (g: PlayerGame, roleId: string): string | undefined => g.roles.find((r) => r.id === roleId)?.name;

/** While choices are up, the screen's last line spoken, so the player sees what they answer; absent while a line is told. */
export function recallAt(g: PlayerGame, at: Standing | undefined, choices: number): { readonly speaker?: string; readonly text: string } | undefined {
  const last = at !== undefined && at.line === undefined && choices > 0 ? at.lines.at(-1) : undefined;
  if (last === undefined) return undefined;
  const speaker = speakerOf(g, last.roleId);
  return { text: last.text, ...(speaker === undefined ? {} : { speaker }) };
}
