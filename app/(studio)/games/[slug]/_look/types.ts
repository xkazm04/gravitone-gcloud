// THE LOOK DEPARTMENT'S ONE PROPS TYPE (spark games S3 P0): every Look variant (./variants/A|B|C) receives exactly this.
// The HUD and art proposals with whose they are, the owner's picks (this visit only: nothing is written yet), the
// asks to the agent for three new, and a preview of one HUD over one screen. The screens, roles and faces are the
// player's cut (../_player/playView.ts), so a preview here is the screen the player draws.
import type { HudFontId, HudFontKind, HudStyle } from "@gt/domain/gameLook";

import type { RoomArt } from "../../_port/types.ts";
import type { PlayScreen } from "../_player/playView.ts";
import type { PlayerRole } from "../_player/types.ts";

export type LookGame = {
  readonly slug: string;
  readonly title: string;
  readonly side: "fixture" | "real";
  /** The picked concept's look in words. */
  readonly look?: string;
  /** Present on a game another device owns, named: asks to the agent are off. */
  readonly locked?: string;
  /** Where a picture whose bytes are not here was drawn. */
  readonly elsewhere: string;
};

/** A curated HUD face: its id, family name, kind, and the CSS font-family value that draws in it. */
export type LookFont = { readonly id: HudFontId; readonly name: string; readonly kind: HudFontKind; readonly family: string };

export type LookAsk = "hud" | "art";

export type LookState = {
  /** `game`: held on the game; `fixture`: the fixture universe's stand-ins, never the agent's answer. */
  readonly source: "game" | "fixture";
  readonly hud: readonly HudStyle[];
  readonly art: readonly RoomArt[];
  /** The owner's picks: this visit's, else the game's; null for none. */
  readonly pickedHud: string | null;
  readonly pickedArt: string | null;
  /** One HUD over one screen, larger. */
  readonly preview: { readonly hudId: string; readonly screenId: string } | null;
  /** The ask in flight, and the asks sent this visit (the agent answers in the game, and the room re-reads it). */
  readonly asking: LookAsk | null;
  readonly asked: ReadonlySet<LookAsk>;
  /** The refusal of the last ask, verbatim. */
  readonly error: string | null;
};

export type LookActs = {
  readonly pickHud: (id: string | null) => void;
  readonly pickArt: (id: string | null) => void;
  /** Ask the agent for three new: a direction on the relay, the same as a one-press direction. */
  readonly ask: (what: LookAsk) => void;
  readonly preview: (hudId: string, screenId: string) => void;
  readonly closePreview: () => void;
  /** Take a screen in hand in the room (the stage under the department follows). */
  readonly select: (screenId: string) => void;
};

export type LookProps = {
  readonly game: LookGame;
  readonly screens: ReadonlyMap<string, PlayScreen>;
  readonly roles: ReadonlyMap<string, PlayerRole>;
  readonly fonts: readonly LookFont[];
  /** The screen in hand in the room. */
  readonly sel: string;
  readonly look: LookState;
  readonly acts: LookActs;
};
