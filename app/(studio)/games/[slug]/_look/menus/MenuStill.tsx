"use client";

// ONE PAGE OF A GAME'S MENUS, DRAWN (spark game-engine WP-B3): the player's own tree and sheets (@gt/player ShellStill), this
// game's pictures and HUD, and a play of its own story half way through (shell/sample.ts). Inert, so whoever draws it
// names it. Loaded on its own (./lazy.tsx): the room's first load carries none of @gt/player.
import { useMemo } from "react";

import type { HudStyle } from "@gt/domain/gameLook";
import type { ShellPage } from "@gt/domain/gameShell";
import { ShellStill } from "@gt/player/components/ShellStill.tsx";
import type { PlayerGame } from "@gt/player/game";
import type { MediaResolver } from "@gt/player/media";
import { pageView, type PageView } from "@gt/player/shell/pages";
import { sampleInput, sampleOf, type Sample } from "@gt/player/shell/sample";
import type { Device } from "@gt/player/shell/skin";

import { hudFamily } from "../../../_fonts/family.ts";
import type { MenuSource } from "./source.ts";
import type { Sheet } from "./useMenus.ts";

/** A play is walked once for a game, however many previews are up. */
const samples = new WeakMap<PlayerGame, Sample>();
function sampled(game: PlayerGame): Sample {
  const held = samples.get(game) ?? sampleOf(game);
  samples.set(game, held);
  return held;
}

/** A page's words and pictures, no picture wider than `width`. */
export function menuPage(source: MenuSource, page: ShellPage, width: number): PageView {
  const media: MediaResolver = (sha, kind, w) => source.media(sha, kind, Math.min(w ?? width, width));
  return pageView(page, sampleInput(source.game, media, sampled(source.game)));
}

export type MenuStillProps = {
  readonly source: MenuSource;
  readonly page: ShellPage;
  readonly device: Device;
  readonly hud: HudStyle | undefined;
  readonly sheet: Sheet;
  /** The item in hand; absent = the one the page opens on. */
  readonly at?: number | undefined;
  readonly width: number;
  /** Absent: still, as every small preview is. */
  readonly moving?: boolean;
};

export function MenuStill({ source, page, device, hud, sheet, at, width, moving = false }: MenuStillProps) {
  const view = useMemo(() => menuPage(source, page, width), [source, page, width]);
  return <ShellStill view={view} device={device} hud={hud} faces={hudFamily} sheet={sheet.css} at={at} still={!moving} />;
}
