"use client";

// THE LOOK DEPARTMENT (spark games S3 P0): the room's sixth lens, key L - a game's HUD and art style as proposals in
// threes, the owner's pick, a HUD on the monitor over the screen in hand, and the asks for three new. Drawn over the
// floor, so the ribbon above keeps its place and the arrows still walk the screen in hand the monitor follows. The
// look it draws is the room's (a pending act's answer over the game's, ./overlay.ts, shared with the player); the
// state is ./useLook.ts; the desk that draws it is ./Look.tsx (the console direction, the S3 round's pick); the
// target the monitor stands on is the room's, shared with the player.
import { useMemo, type Dispatch, type SetStateAction } from "react";

import { pictureUrl, type RoomLook } from "../../_port/types.ts";
import type { Target } from "../_player/devices/useTarget.ts";
import { playView } from "../_player/playView.ts";
import type { PlayerRole } from "../_player/types.ts";
import { useLive, useRoom } from "../_room/RoomContext.tsx";
import { Look } from "./Look.tsx";
import type { LookProps } from "./types.ts";
import type { LookOverlay } from "./overlay.ts";
import { useLook } from "./useLook.ts";
import l from "./look.module.css";

export type LookHostProps = {
  readonly look: RoomLook;
  readonly overlay: LookOverlay | null;
  readonly onOverlay: Dispatch<SetStateAction<LookOverlay | null>>;
  readonly target: Target;
};

export function LookHost({ look: shown, overlay, onOverlay, target }: LookHostProps) {
  const { m, s, select, acts, refresh, locked, elsewhere } = useRoom();
  const { answered } = useLive();
  const view = m.view;
  const pv = useMemo(() => playView(view), [view]);
  const screens = useMemo(() => new Map(pv.screens.map((x) => [x.id, x])), [pv]);
  const roles = useMemo(
    () => new Map(view.game.roles.map((r): [string, PlayerRole] => {
      const face = pictureUrl(view.sheets[r.id], 320);
      return [r.id, { id: r.id, name: r.name, cast: r.voiceId !== undefined, ...(face === undefined ? {} : { face }) }];
    })),
    [view],
  );
  const sel = m.screen.has(s.sel) ? s.sel : m.start;
  const look = useLook({ view, look: shown, overlay, onOverlay, sel, answered, acts, locked: locked !== undefined, select: (id) => select(id, "centre"), refresh });
  const concept = view.game.concepts.find((c) => c.picked === true) ?? view.game.concepts[0];
  const props: LookProps = {
    game: { slug: view.game.slug, title: view.game.title, side: view.side, elsewhere, ...(concept === undefined ? {} : { look: concept.look }), ...(locked === undefined ? {} : { locked }) },
    screens,
    roles,
    sel,
    look: look.state,
    acts: look.acts,
    target,
  };
  return (
    <section className={l.host} data-role="look" aria-label="Look">
      <Look {...props} />
    </section>
  );
}
