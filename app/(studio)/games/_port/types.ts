// THE /games PORT'S SHAPES (spark games S2 WP4). The Production Room (WP5, ../[slug]) reads `RoomView` and nothing else;
// the /games list reads `GameRow`. Plain serialisable data: every derived figure (beat, act, counts) is computed on the
// server from the game as it is now (@gt/domain/gameRoom), never stored. Absent = key omitted.
//
// A PICTURE is a blob sha with a URL when its bytes are on this device. `url` absent = the honest absent state: the
// picture exists (it was drawn, on the device `readOnly` names, or on the fixture side's owner) and is not here. The URL
// is the kernel blob route; `pictureUrl(p, w)` gives the same picture at a grid width (320 | 640 | 1280).

import type { GameCasting } from "@/lib/games/castRead";
import type { Drift } from "@gt/domain/productionGraph";
import type { Game, GameStage } from "@gt/domain/game";
import type { ArtStyle, HudOrnamentSlot, HudStyle, ShellStyle } from "@gt/domain/gameLook";
import type { GameAct, GameDepartments, GameSpeaker } from "@gt/domain/gameRoom";
import type { Pose } from "@gt/domain/gameStaging";
import type { Finding } from "@gt/domain/gameValidate";

export type RoomPicture = {
  readonly sha: string;
  /** `/api/blob/<sha>?type=image/png`; absent when the bytes are not on this device. */
  readonly url?: string;
};

export type RoomVariant = {
  readonly id: string;
  readonly picture: RoomPicture;
  /** What it was drawn against: `plate:<locationId>`, `sheet:<roleId>`. */
  readonly refs: readonly string[];
  readonly drift?: Drift;
  readonly at: string;
};

export type RoomScreen = {
  readonly id: string;
  /** 0-based: the longest path to it from a root. */
  readonly beat: number;
  /** 1-based act, from the id block. */
  readonly act: number;
  /** The screens with a choice into it, each once. */
  readonly from: readonly string[];
  /** The picture shown: the picked variant, else the first drawn. Absent: nothing drawn yet. */
  readonly picture?: RoomPicture & { readonly variantId: string };
  readonly picked?: string;
  readonly variants: readonly RoomVariant[];
  readonly lines: number;
  /** Lines with a take, and of them the ones whose played take no longer matches the words. */
  readonly voiced: number;
  readonly stale: number;
  /** The validator's findings on this screen. */
  readonly findings: number;
};

/** (S3 WP-L3) A HUD's drawn ornaments as addresses on this device, by slot: a slot is present only when its bytes are
 *  here. Room-side only - never on the door, so a kept tweak sends the HUD without it (../[slug]/_look/hud.ts bareHud). */
export type HudOrnamentUrls = Partial<Record<HudOrnamentSlot, string>>;
export type RoomHud = HudStyle & { readonly ornamentUrls?: HudOrnamentUrls };

/** An art style with its sample's picture resolved on this device (present when a sample was drawn). */
export type RoomArt = ArtStyle & { readonly sample?: RoomPicture };

/**
 * The HUD and art-style proposals the room shows, and the owner's picks. `source` says whose they are: `game` - held
 * on the game; `fixture` - the fixture universe's stand-ins (./fixtureLook.ts), shown because the game holds none,
 * and never to be read as the agent's answer.
 */
export type RoomLook = {
  readonly source: "game" | "fixture";
  /** The items tagged `fixture` on the desk, by id (./look.ts standInOf): stand-ins, written down or not. */
  readonly standIn: { readonly hud: readonly string[]; readonly art: readonly string[] };
  readonly hud: readonly RoomHud[];
  readonly art: readonly RoomArt[];
  readonly pickedHud?: string;
  readonly pickedArt?: string;
};

/** A game's shells without their stylesheets; one is read whole with GamesPort.shell. `picked` absent = the engine's
 *  plain shell. Beside `look`, not in it: no HUD or art act touches them. */
export type RoomShell = Omit<ShellStyle, "css">;
export type RoomShells = { readonly held: readonly RoomShell[]; readonly picked?: string };

export type RoomPortrait = { readonly pose: Pose; readonly picture: RoomPicture; readonly dry?: true };

export type RoomReadOnly = { readonly owner: string; readonly ownerName?: string; readonly at: string };

export type RoomView = {
  readonly side: "fixture" | "real";
  /** Its `look` holds no shells: they are `shells`. */
  readonly game: Game;
  readonly stage: GameStage;
  /** Present on a game another device owns: every owner act refuses it. */
  readonly readOnly?: RoomReadOnly;
  /** Screens on the longest path (deepest beat + 1). */
  readonly longest: number;
  /** In game.screens order. */
  readonly screens: readonly RoomScreen[];
  readonly acts: readonly GameAct[];
  readonly departments: GameDepartments;
  readonly speakers: readonly GameSpeaker[];
  /** Per location id / role id, only where one is drawn. */
  readonly plates: Readonly<Record<string, RoomPicture>>;
  readonly sheets: Readonly<Record<string, RoomPicture>>;
  /** Per role id, the drawn poses: a dry round's stand-in card is among them, as it is in the player. */
  readonly portraits: Readonly<Record<string, readonly RoomPortrait[]>>;
  /** The staging fields the owner decided, as @gt/domain/gameOwned spells them. */
  readonly owned: readonly string[];
  readonly findings: readonly Finding[];
  /** The look proposals and picks (./look.ts). */
  readonly look: RoomLook;
  readonly shells: RoomShells;
};

export type GameRow = {
  readonly slug: string;
  readonly title: string;
  readonly stage: GameStage;
  readonly screens: number;
  readonly updatedAt: string;
  readonly readOnly?: RoomReadOnly;
  /** The start screen's picture, when one is drawn. */
  readonly cover?: RoomPicture;
};

export type GamesPort = {
  readonly listGames: () => Promise<readonly GameRow[]>;
  /** The room, or undefined for a game that does not exist. A game.json that does not read throws its own sentence. */
  readonly room: (slug: string) => Promise<RoomView | undefined>;
  /** One held shell with its stylesheet; undefined when the game or the shell is not there. */
  readonly shell: (slug: string, id: string) => Promise<ShellStyle | undefined>;
  /** One speaker's casting rounds (a role, or `narrator`); undefined when the game or the speaker is not there. */
  readonly casting: (slug: string, roleId: string) => Promise<GameCasting | undefined>;
};

/** The picture at a grid width (the blob route makes and keeps a WebP no wider than `w`), or undefined when absent. */
export function pictureUrl(p: RoomPicture | undefined, w?: 320 | 640 | 1280): string | undefined {
  if (p?.url === undefined) return undefined;
  return w === undefined ? p.url : `${p.url}&w=${w}`;
}
