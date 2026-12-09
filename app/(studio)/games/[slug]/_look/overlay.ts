// THE LOOK AN ACT IS ABOUT TO LEAVE (spark games S3 WP-L1), pure: the room draws an owner's look act before the store
// answers it - the same pure act the store runs (@gt/domain/gameLookActs), over the look as the room shows it - and
// holds that answer over the game it was made on. A re-read of the game (a new `updatedAt`) supersedes it; a refusal
// takes it back. The desk and the player both read the look through `shownLook`, so a pick reaches the player at once.
import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { GameLook } from "@gt/domain/gameLook";

import type { RoomLook, RoomShells } from "../../_port/types.ts";
import { shellsAsLook } from "./menus/source.ts";

export type LookOverlay = {
  /** The game's stamp the act was made over. */
  readonly at: string;
  readonly look: RoomLook;
  /** The menus, which the port keeps beside the look: their pick is one of the same acts. */
  readonly shells: RoomShells;
};

/** The look the room shows: an act's answer still pending over this game, else the game's as read. */
export function shownLook(look: RoomLook, at: string, o: LookOverlay | null): RoomLook {
  return o !== null && o.at === at ? o.look : look;
}
export function shownShells(shells: RoomShells, at: string, o: LookOverlay | null): RoomShells {
  return o !== null && o.at === at ? o.shells : shells;
}

/** The look a pure act leaves, as the room draws it: the art keeps its resolved samples, the stand-ins their tag (an
 *  act adds only the owner's). */
export function lookAfter(game: Game, look: RoomLook, shells: RoomShells, op: (g: Game, l: GameLook) => Result<Game>): Result<Omit<LookOverlay, "at">> {
  const held: GameLook = {
    hud: look.hud,
    art: look.art,
    ...shellsAsLook(shells),
    ...(look.pickedHud === undefined ? {} : { pickedHud: look.pickedHud }),
    ...(look.pickedArt === undefined ? {} : { pickedArt: look.pickedArt }),
  };
  const r = op(game, held);
  if (!r.ok) return r;
  const next = r.value.look ?? {};
  return ok({
    look: {
      source: "game",
      standIn: look.standIn,
      hud: next.hud ?? [],
      art: look.art,
      ...(next.pickedHud === undefined ? {} : { pickedHud: next.pickedHud }),
      ...(next.pickedArt === undefined ? {} : { pickedArt: next.pickedArt }),
    },
    shells: { held: shells.held, ...(next.pickedShell === undefined ? {} : { picked: next.pickedShell }) },
  });
}
