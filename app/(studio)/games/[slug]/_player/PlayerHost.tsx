"use client";

// THE PLAYER OVER THE ROOM (spark games S3 P0): a full-screen overlay opened by "Play from here" on a screen card, or
// by /games/<slug>/play?from=s-N. It is a `sheet` on the layer stack in the `gameplay` key mode, so the room's keys
// stop under it and Escape closes it; closing selects, in the room, the screen the player was on. The state is
// ./usePlayer.ts; the three directions (./variants/A|B|C) draw it from one props type (./types.ts) behind a
// throwaway A/B/C strip (/prototype Phase 2).
import { useMemo, useRef, useState } from "react";

import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";
import { useLayer } from "@gt/ui/layers/useLayer";

import { pictureUrl, type RoomView } from "../../_port/types.ts";
import { hudInForce } from "../_look/hud.ts";
import { playView } from "./playView.ts";
import type { PlayerProps, PlayerRole } from "./types.ts";
import { usePlayer } from "./usePlayer.ts";
import { PlayerA } from "./variants/A/PlayerA.tsx";
import { PlayerB } from "./variants/B/PlayerB.tsx";
import { PlayerC } from "./variants/C/PlayerC.tsx";
import { VariantTabs, type Variant } from "./VariantTabs.tsx";
import h from "./host.module.css";

const DRAWN = { A: PlayerA, B: PlayerB, C: PlayerC } as const;
const NINE = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export type PlayerHostProps = {
  readonly view: RoomView;
  /** The screen the player opens on. */
  readonly from: string;
  /** The HUD the owner picked in the Look department this visit, over the game's own pick. */
  readonly pickedHud: string | null;
  readonly onExit: (screenId: string) => void;
};

export function PlayerHost({ view, from, pickedHud, onExit }: PlayerHostProps) {
  const panel = useRef<HTMLElement | null>(null);
  const [variant, setVariant] = useState<Variant>("A");
  const pv = useMemo(() => playView(view), [view]);
  const screens = useMemo(() => new Map(pv.screens.map((s) => [s.id, s])), [pv]);
  const roles = useMemo(
    () => new Map(view.game.roles.map((r): [string, PlayerRole] => {
      const face = pictureUrl(view.sheets[r.id], 320);
      return [r.id, { id: r.id, name: r.name, cast: r.voiceId !== undefined, ...(face === undefined ? {} : { face }) }];
    })),
    [view],
  );
  const { state, acts } = usePlayer(pv, from, onExit);
  useLayer(true, { kind: "sheet", mode: "gameplay", panelRef: panel, onClose: () => acts.exit() });
  useKeys("gameplay", {
    choose: ({ index }) => {
      const c = state?.linesDone === true ? state.offered[index] : undefined;
      if (c === undefined) return false;
      acts.choose(c.id);
    },
    next: () => (state === null || state.linesDone ? false : acts.next()),
    back: () => (state !== null && state.walk.length > 1 ? acts.back() : false),
    restart: () => acts.restart(),
    drawer: () => acts.toggleDrawer(),
    room: () => acts.exit(),
  });

  const hud = hudInForce(view.look.hud, pickedHud ?? view.look.pickedHud);
  const Drawn = DRAWN[variant];
  const props: PlayerProps | null =
    state === null
      ? null
      : {
          game: { slug: pv.slug, title: pv.title, side: pv.side, flags: pv.flags, longest: pv.longest, elsewhere: pv.elsewhere, ...(pv.start === undefined ? {} : { start: pv.start }), ...(pv.owner === undefined ? {} : { owner: pv.owner }) },
          screens,
          roles,
          look: view.look,
          ...(hud === undefined ? {} : { hud }),
          player: state,
          acts,
        };
  return (
    <section ref={panel} className={h.host} data-role="player" role="dialog" aria-modal="true" aria-label={`Play ${pv.title} from ${from}`} tabIndex={-1}>
      <header className={h.bar}>
        <b className={h.title}>{pv.title}</b>
        {pv.owner !== undefined && <span className={h.owner}>on {pv.owner}</span>}
        <VariantTabs value={variant} onChange={setVariant} label="Player variant" />
        <button type="button" className={h.close} onClick={() => acts.exit()} aria-label={`Back to the room at ${state?.here.screen ?? from}`}>
          Esc
        </button>
      </header>
      <div className={h.body}>{props === null ? <span className={h.none}>{from} · not in this game</span> : <Drawn {...props} />}</div>
      <footer className={h.keys}>
        <Keycaps mode="gameplay" label="Play keys" only={{ choice: NINE.slice(0, Math.min(9, state?.offered.length ?? 0)) }} />
      </footer>
    </section>
  );
}
