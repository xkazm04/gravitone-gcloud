"use client";

// THE SERVICE HATCH (spark games S3, the console direction): the owner's side of a test, shut until asked (key D or the
// owner toggle) - again from the screen it was opened on, over from the start, the road walked as pictures to jump back
// along, the screen's script with its takes, and the flags on the screen in hand, editable. The path, the flags and the
// script are the shared parts (./parts.tsx), mounted in this rack. Every act puts the player at a position
// (@gt/player Player.place); the story's own moves stay the player's.
import { useMemo, useState } from "react";

import { useEar } from "@gt/ui/components/audio/useEar.ts";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";

import { changedFlags, hereOf } from "@gt/domain/gamePlay";
import { arrive, type Play } from "@gt/domain/gameRun";
import type { Player } from "@gt/player/player";

import type { RoomView } from "../../_port/types.ts";
import type { RoomActs } from "../_room/acts.ts";
import type { Origin } from "./origin.ts";
import { KeepWalk } from "./KeepWalk.tsx";
import type { PinActs } from "./PinBar.tsx";
import { FlagPanel, Lines, PathStrip } from "./parts.tsx";
import { playView } from "./playView.ts";
import s from "./service.module.css";

export type ServicePanelProps = { readonly view: RoomView; readonly from: string; readonly origin: Origin; readonly player: Player; readonly play: Play; readonly elsewhere: string; readonly keepWalk: RoomActs["keepWalk"]; readonly keepAt?: PinActs["keepAt"] | undefined; readonly onKept: () => void };

const NONE: ReadonlySet<string> = new Set();

export function ServicePanel({ view, from, origin, player, play, elsewhere, keepWalk, keepAt, onKept }: ServicePanelProps) {
  const screens = useMemo(() => new Map(playView(view).screens.map((x) => [x.id, x])), [view]);
  const ear = useEar();
  const [heard, setHeard] = useState<string | null>(null);
  const here = hereOf(play.walk);
  const sc = screens.get(here?.screen ?? "");
  if (here === undefined || sc === undefined) return null;
  const { flags, start } = view.game;
  const steps = origin.play.walk.length - 1;
  const onPlay = (id: string): void => {
    const take = sc.lines.find((l) => l.id === id)?.take;
    if (take === undefined) return;
    setHeard(id);
    ear.toggle(take);
  };
  return (
    <aside id="console-service" className={s.hatch} aria-label="Owner">
      <div className={s.transport}>
        <Button label={`again from ${from}`} size="sm" onPress={() => player.place(origin.play)} />
        <Button label={`over from ${start ?? "the start"}`} size="sm" onPress={() => player.newGame()} />
      </div>
      <section className={s.bay} aria-label="Path walked">
        <CapsHeading text="path" tally={{ value: play.walk.length, label: "steps" }} />
        <PathStrip label="Path walked" walk={play.walk} screens={screens} elsewhere={elsewhere} onJump={(at) => player.place(arrive(play.walk.slice(0, at + 1)))} />
        {view.readOnly === undefined && <KeepWalk key={here.screen} slug={view.game.slug} play={play} title={sc.title} keepWalk={keepWalk} keepAt={keepAt} onKept={onKept} />}
        {origin.reached ? (
          <span className={s.origin}>
            {origin.walked === true ? "flags from the walk" : `flags from the shortest path to ${from}`} · {steps} {steps === 1 ? "step" : "steps"}
          </span>
        ) : (
          <span className={s.origin} data-unreached="">
            no play-through from {start ?? "the start"} reaches {from} · initial flags
          </span>
        )}
      </section>
      <section className={s.bay} aria-label="Script">
        <CapsHeading text={`${sc.id} · script`} tally={{ value: sc.lines.length, label: "lines" }} />
        <Lines lines={sc.lines} playing={ear.at === null ? null : heard} unheard={NONE} onPlay={onPlay} />
        {ear.failed !== null && <ErrorLine message={ear.failed} live />}
      </section>
      {flags.length > 0 && (
        <FlagPanel flags={flags} state={here.flags} changed={changedFlags(play.walk)} onSet={(name, value) => player.place({ ...play, walk: [...play.walk.slice(0, -1), { ...here, flags: { ...here.flags, [name]: value } }], future: [] })} />
      )}
    </aside>
  );
}
