"use client";

// THE LOOK DEPARTMENT (spark games S3 P0): the room's sixth lens, key L - a game's HUD and art style as proposals in
// threes, the owner's pick, a HUD on the monitor over the screen in hand, and the asks for three new. Drawn over the
// floor, so the ribbon above keeps its place and the arrows still walk the screen in hand the monitor follows. The
// look it draws is the room's (a pending act's answer over the game's, ./overlay.ts, shared with the player); the
// state is ./useLook.ts; the desk that draws it is ./Look.tsx (the console direction, the S3 round's pick); the
// target the monitor stands on is the room's, shared with the player. The look's draws read the room through the look
// desk (./desk.tsx), the one the new game's Look step also provides.
import { useEffect, useMemo, type Dispatch, type SetStateAction } from "react";

import { isCast } from "@gt/domain/game";

import { pictureUrl, type RoomLook, type RoomShells } from "../../_port/types.ts";
import type { Target } from "../_player/devices/useTarget.ts";
import { playView } from "../_player/playView.ts";
import type { PlayerRole } from "../_player/types.ts";
import { useLive, useRoom } from "../_room/RoomContext.tsx";
import { LookDeskProvider, type LookDesk } from "./desk.tsx";
import { drawnLooks } from "./drawn.ts";
import { stepScreens } from "./previewScreens.ts";
import { Look } from "./Look.tsx";
import { menuSource, onMonitor, type OnMonitor } from "./menus/source.ts";
import { useMenus } from "./menus/useMenus.ts";
import type { LookProps } from "./types.ts";
import type { LookOverlay } from "./overlay.ts";
import { useLook } from "./useLook.ts";
import l from "./look.module.css";

export type LookHostProps = {
  readonly look: RoomLook;
  readonly shells: RoomShells;
  readonly overlay: LookOverlay | null;
  readonly onOverlay: Dispatch<SetStateAction<LookOverlay | null>>;
  readonly target: Target;
  /** The menus on the monitor while their bank is up, for the agent bar: "the second, but darker" has to say of what. */
  readonly onMenu: (on: OnMonitor | undefined) => void;
};

export function LookHost({ look: shown, shells, overlay, onOverlay, target, onMenu }: LookHostProps) {
  const { m, s, select, acts, refresh, locked, elsewhere } = useRoom();
  const { answered, jobs } = useLive();
  const view = m.view;
  const pv = useMemo(() => playView(view), [view]);
  // A game with no screen yet stands on the same preview as the new game's Look step (./previewScreens.ts): its
  // concept's first line on a flat ground in the HUD's colours, or a drawn art sample in its place.
  const bare = pv.screens.length === 0;
  const preview = useMemo(() => (bare ? stepScreens(view, shown) : undefined), [bare, view, shown]);
  const screens = useMemo(() => preview?.screens ?? new Map(pv.screens.map((x) => [x.id, x])), [preview, pv]);
  const roles = useMemo(
    () => new Map(view.game.roles.map((r): [string, PlayerRole] => {
      const face = pictureUrl(view.sheets[r.id], 320);
      return [r.id, { id: r.id, name: r.name, cast: isCast(r), ...(face === undefined ? {} : { face }) }];
    })),
    [view],
  );
  const sel = preview !== undefined ? preview.start : m.screen.has(s.sel) ? s.sel : m.start;
  const look = useLook({ view, look: shown, shells, overlay, onOverlay, sel, answered, acts, locked: locked !== undefined, select: (id) => (m.screen.has(id) ? select(id, "centre") : undefined), refresh });
  const concept = view.game.concepts.find((c) => c.picked === true) ?? view.game.concepts[0];
  const drawn = useMemo(() => drawnLooks(view.game, shown.art), [view.game, shown.art]);
  const slug = view.game.slug;
  const menus = useMenus(slug, shells, acts.readShell);
  const source = useMemo(() => menuSource(view, shown), [view, shown]);
  const { bank, onAir, page } = menus;
  useEffect(() => {
    onMenu(bank === "menus" ? onMonitor(onAir, page, target.device) : undefined);
  }, [onMenu, bank, onAir, page, target.device]);
  useEffect(() => () => onMenu(undefined), [onMenu]);
  const desk = useMemo((): LookDesk => ({ slug, locked, jobs, refresh, askArtSample: acts.askArtSample, askOrnaments: acts.askOrnaments, confirm: acts.confirm }), [slug, locked, jobs, refresh, acts]);
  const props: LookProps = {
    game: { slug: view.game.slug, title: view.game.title, side: view.side, elsewhere, ...(concept === undefined ? {} : { look: concept.look }), ...(locked === undefined ? {} : { locked }) },
    screens,
    roles,
    sel,
    look: look.state,
    acts: look.acts,
    target,
    menus,
    source,
    drawn,
    ...(preview === undefined ? {} : { ground: "plain" as const, ...(preview.sampled === undefined ? {} : { sampled: preview.sampled }) }),
  };
  return (
    <section className={l.host} data-role="look" aria-label="Look">
      <LookDeskProvider value={desk}>
        <Look {...props} />
      </LookDeskProvider>
    </section>
  );
}
