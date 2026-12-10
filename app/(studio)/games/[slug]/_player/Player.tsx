"use client";

// THE PLAYER - CONSOLE (spark games S3; the owner's pick of the round's three directions). The game as a shipped
// product on real hardware: @gt/player runs inside a target - a TV across the room on a pad, a phone in portrait under
// a thumb, a desktop window under a mouse - and the HUD is judged by how it survives there: the target's safe limits
// laid over it, and its type sizes read off on the spec plate. The target is the room's, so the Look department's
// monitor stands on the same one. The owner's tools stay in a service hatch, shut until asked (D), and only over a
// test: a flag turned by hand must not end in a player's save.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { DeviceShell } from "@gt/ui/components/device/DeviceShell.tsx";
import { DeviceSwitch } from "@gt/ui/components/device/DeviceSwitch.tsx";
import { Readout } from "@gt/ui/components/device/Readout.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";
import "@gt/ui/keymap/pinBindings";

import { hereOf } from "@gt/domain/gamePlay";
import type { Play } from "@gt/domain/gameRun";
import { GamePlayer } from "@gt/player/components/GamePlayer.tsx";
import { standing } from "@gt/player/game";
import type { LiveSeam } from "@gt/player/live/seam";
import { choicesAt, strandedAt } from "@gt/player/state/moves";

import { hudFamily } from "../../_fonts/family.ts";
import type { RoomHud, RoomView } from "../../_port/types.ts";
import { hudInForce } from "../_look/hud.ts";
import type { RoomActs } from "../_room/acts.ts";
import { Limits } from "./devices/DeviceScreen.tsx";
import { readoutOf } from "./devices/target.ts";
import type { Target } from "./devices/useTarget.ts";
import type { Origin } from "./origin.ts";
import { PlayFrame } from "./PlayFrame.tsx";
import { PinBar, type PinActs, type PinAt } from "./PinBar.tsx";
import { pinAt } from "./pinAt.ts";
import { ServicePanel } from "./ServicePanel.tsx";
import { usePlayer } from "./usePlayer.ts";
import { worldSeams, type WorldActs } from "./worldSeams.ts";
import c from "./player.module.css";

export type PlayConsoleProps = {
  readonly view: RoomView;
  readonly from: string;
  /** Where a test begins; absent = the whole game. */
  readonly origin: Origin | undefined;
  readonly target: Target;
  readonly readShell: RoomActs["readShell"];
  readonly keepWalk: RoomActs["keepWalk"];
  readonly live: RoomActs["live"];
  readonly onKept: () => void;
  /** Where a picture whose bytes are not here was drawn. */
  readonly elsewhere: string;
  readonly onWhole: (whole: boolean) => void;
  /** An as-if game (./sandbox.ts): a test whatever the rail asks, so the rail does not offer the whole game. */
  readonly asIf?: boolean | undefined;
  readonly onAt: (play: Play | undefined) => void;
  /** (spark dating-sim) The live world's acts: the scene written ahead, a live scene's late picture, a run read back. */
  readonly worldActs?: WorldActs | undefined;
  /** tiger C1: the pin's acts; absent until the room hands them over, and then the pin's line cannot send. */
  readonly pin?: PinActs | undefined;
  /** The pick the walk it opened at could not take on the game as it is now. */
  readonly broke?: { readonly pick: string; readonly index: number; readonly screen: string } | undefined;
};

export function PlayConsole({ view, from, origin, target, readShell, keepWalk, live, onKept, elsewhere, onWhole, onAt, pin, broke, asIf = false, worldActs }: PlayConsoleProps) {
  const [seams] = useState(() => worldSeams(view.game.slug, worldActs ?? {}));
  const { player, media, sheet } = usePlayer(view, origin, readShell, asIf, seams.runs);
  const s = useSyncExternalStore(player.subscribe, player.snapshot, player.snapshot);
  const [owner, setOwner] = useState(false);
  const [pinning, setPinning] = useState<PinAt>();
  const box = useRef<HTMLDivElement>(null);
  const { device, safe } = target;
  const game = view.game;
  const at = standing(game, s.play);
  useEffect(() => onAt(s.play), [onAt, s.play]);
  useKeys("gameplay", {
    drawer: () => (origin === undefined ? false : setOwner((o) => !o)),
    pin: () => {
      const p = player.page === "play" ? player.snapshot().play : undefined;
      const at = p === undefined ? undefined : pinAt(game, p, box.current);
      if (at === undefined) return false;
      setPinning(at);
    },
  });
  const unpin = (): void => {
    setPinning(undefined);
    box.current?.querySelector<HTMLElement>("[role=application]")?.focus({ preventScroll: true });
  };
  // The game's picked HUD (with the room's pending pick over it, ../_look/overlay.ts), else the first proposed.
  const hud: RoomHud | undefined = hudInForce(view.look.hud, view.look.pickedHud);
  // A live screen asks the room's Server Action with the flags and open choices as they stand now; any refusal is null,
  // and null lets the choices simply appear.
  const ask: LiveSeam = useCallback(
    async (i) => {
      const p = player.snapshot().play;
      const here = p === undefined ? undefined : hereOf(p.walk);
      if (p === undefined || here === undefined) return null;
      const open = choicesAt(game, p).filter((c) => c.locked !== true).map((c) => c.id);
      const runId = player.runId;
      const r = await live({ slug: game.slug, screenId: i.screenId, ...(runId === undefined ? {} : { runId }), flags: here.flags, open, history: [...i.history], text: i.text }).catch(() => /* drop: a failed live turn is no answer; the screen's choices appear */ null);
      return r !== null && r.ok ? r.value : null;
    },
    [player, game, live],
  );
  return (
    <div ref={box} className={c.console} data-owner={owner ? "" : undefined}>
      <div className={c.bench}>
        <div className={c.rail}>
          <DeviceSwitch device={device} onDevice={target.setDevice} safe={safe} onSafe={target.setSafe} />
          {!asIf && <Toggle label="whole game" on={origin === undefined} onToggle={onWhole} />}
          {at !== undefined && (
            <span className={c.where}>
              <b>{at.screen.id}</b> {at.screen.title}
            </span>
          )}
          {origin?.reached === false && <Chip label={`not reached from ${game.start ?? "the start"}`} tone="amber" casing="lower" />}
          {strandedAt(game, s.play) && <Chip label="no way on and no ending" tone="rose" casing="lower" />}
          {broke !== undefined && <Chip label={`pick ${broke.index + 1}, ${broke.pick}, is not open on ${broke.screen}`} tone="rose" casing="lower" />}
          {origin !== undefined && (
            <span className={c.owner}>
              <Toggle label="owner" on={owner} onToggle={setOwner} shortcut={{ mode: "gameplay", verb: "drawer" }} controls="console-service" />
            </span>
          )}
        </div>
        <div className={c.stand}>
          <DeviceShell device={device} title={game.title}>
            {sheet !== undefined && <GamePlayer player={player} device={device} hud={hud} faces={hudFamily} media={media} sheet={sheet.css} live={ask} world={seams.world} paint={seams.paint} frame={(v) => <PlayFrame v={v} absent={elsewhere} />} />}
            {safe && <Limits device={device} />}
          </DeviceShell>
        </div>
        <Readout
          device={device}
          {...readoutOf(device, hud)}
          trail={
            <>
              <span>{hud?.name ?? "studio type"}</span>
              {view.look.source === "fixture" && hud !== undefined && <SourceTag kind="fixture" />}
              {at !== undefined && s.play !== undefined && (
                <span>
                  line {Math.min(s.play.line + 1, at.lines.length)}/{at.lines.length} · step {s.play.walk.length}
                </span>
              )}
            </>
          }
        />
        {sheet?.failed !== undefined && <ErrorLine message={sheet.failed} live />}
        {pinning !== undefined && <PinBar key={`${pinning.focus} ${pinning.choice ?? pinning.line ?? ""} ${pinning.walk?.picks.length ?? -1}`} slug={game.slug} at={pinning} pin={pin?.pin} readOnly={view.readOnly !== undefined} onClose={unpin} onPinned={onKept} />}
      </div>
      {owner && origin !== undefined && s.play !== undefined && <ServicePanel view={view} from={from} origin={origin} player={player} play={s.play} elsewhere={elsewhere} keepWalk={keepWalk} keepAt={pin?.keepAt} onKept={onKept} />}
    </div>
  );
}
