// THE LOOK DEPARTMENT'S ONE PROPS TYPE (spark games S3 P0; the console desk won the S3 round): ./Look.tsx receives
// exactly this from ./LookHost.tsx. The HUD and art proposals with whose they are, the owner's picks (written to the
// game, WP-L1), the owner's session tweaks of a HUD until kept, the asks to the agent for three new, the HUD on
// the monitor, and the target it stands on (the room's, shared with the player). The screens, roles and faces are the
// player's cut (../_player/playView.ts), so a preview here is the screen the player draws.
import type { HudStyle } from "@gt/domain/gameLook";

import type { RoomArt, RoomLook } from "../../_port/types.ts";
import type { Target } from "../_player/devices/useTarget.ts";
import type { PlayScreen } from "../_player/playView.ts";
import type { PlayerRole } from "../_player/types.ts";
import type { DrawnLook } from "./drawn.ts";
import type { MenuSource } from "./menus/source.ts";
import type { Menus } from "./menus/useMenus.ts";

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

export type LookAsk = "hud" | "art" | "menus";

export type LookState = {
  /** `game`: held on the game; `fixture`: the fixture universe's stand-ins, never the agent's answer. */
  readonly source: "game" | "fixture";
  /** The stand-ins, by id, each tagged `fixture` on its own strip or input (../../_port/look.ts standInOf). */
  readonly standIn: RoomLook["standIn"];
  readonly hud: readonly HudStyle[];
  readonly art: readonly RoomArt[];
  /** The owner's picks as the room shows them (a pending act's, else the game's); null for none. */
  readonly pickedHud: string | null;
  readonly pickedArt: string | null;
  /** The owner's tweaks not yet kept, a whole HudStyle under the HUD's id; the HUD itself is untouched. */
  readonly tweaks: Readonly<Record<string, HudStyle>>;
  /** The HUD on the monitor, over one screen. */
  readonly preview: { readonly hudId: string; readonly screenId: string } | null;
  /** The ask in flight, and the asks sent this visit (the agent answers in the game, and the room re-reads it). */
  readonly asking: LookAsk | null;
  readonly asked: ReadonlySet<LookAsk>;
  /** The asks a turn has answered since they were sent. */
  readonly answered: ReadonlySet<LookAsk>;
  /** The refusal of the last ask or act, verbatim. */
  readonly error: string | null;
};

export type LookActs = {
  /** The owner's picks, written to the game (null: none). */
  readonly pickHud: (id: string | null) => void;
  readonly pickArt: (id: string | null) => void;
  /** null: the engine's plain menus. */
  readonly pickMenu: (id: string | null) => void;
  /** Ask the agent for three new: a direction on the relay, the same as a one-press direction. */
  readonly ask: (what: LookAsk) => void;
  readonly preview: (hudId: string, screenId: string) => void;
  /** THE ONE DOOR A TWEAK GOES THROUGH: the HUD as the owner refined it, or null to return it to the HUD (local). */
  readonly tweak: (hudId: string, next: HudStyle | null) => void;
  /** Keep the session tweak of a HUD: a tuned HUD on the game (of a proposal, a new one), picked. */
  readonly keep: (hudId: string) => void;
  /** Drop a tuned HUD from the game; a proposal is never dropped. */
  readonly drop: (hudId: string) => void;
  /** Take a screen in hand in the room (the stage under the department follows). */
  readonly select: (screenId: string) => void;
};

export type LookProps = {
  readonly game: LookGame;
  readonly screens: ReadonlyMap<string, PlayScreen>;
  readonly roles: ReadonlyMap<string, PlayerRole>;
  /** The screen in hand in the room. */
  readonly sel: string;
  readonly look: LookState;
  readonly acts: LookActs;
  readonly target: Target;
  /** The desk's second bank (spark game-engine WP-B3): the menus, and the game their previews are drawn from. */
  readonly menus: Menus;
  readonly source: MenuSource;
  /** (WP-L4) The drawn screens by the look they were drawn in (./drawn.ts). */
  readonly drawn?: readonly DrawnLook[];
  /** (WP-L4) A game with no screen yet: a screen with no picture is a flat ground in the HUD's colours, and the art
   *  style whose sample stands in for it (./previewScreens.ts). */
  readonly ground?: "plain";
  readonly sampled?: string;
};
