"use client";

// THE PLAYER OVER A CUT (tiger games-making S1, after P19/P17): the room's own player (../_player/LazyPlayer.tsx) on the game as
// it is or as if a change were kept, from the same walk; X flips the running play between the two at the position it stands
// (@gt/player Player.setGame reads a play against a changed game as a save would be read, which is why each cut has a stamp of
// its own), and O moves an audition to its next option. A test play: the player keeps its saves in the test store, and a walk
// kept here would be kept on the real game, so keeping one is refused.
//
// Loaded only with the audition or the revisions sheet, both behind next/dynamic.
import { useMemo, useState } from "react";

import type { Game } from "@gt/domain/game";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";
import { ASIF_FACT } from "@gt/ui/keymap/asIfBindings";

import type { WalkTo } from "../_player/origin.ts";
import { useTarget } from "../_player/devices/useTarget.ts";
import { LazyPlayer } from "../_player/LazyPlayer.tsx";
import type { RoomActs } from "./acts.ts";
import { useRoom } from "./RoomContext.tsx";
import x from "./audition.module.css";

const NO_KEEP: RoomActs["keepWalk"] = async () => ({ ok: false, error: { error: "an audition keeps no walk: keep the change first", code: "refused" } });

export type AsIfPlayProps = {
  readonly before: Game;
  readonly after: Game;
  readonly from: string;
  readonly walk?: WalkTo | undefined;
  /** What the after side is: "option 2", "#3". */
  readonly name: string;
  /** The next option, for O; absent where there is none to move to. */
  readonly onNext?: (() => void) | undefined;
  readonly onClose: () => void;
};

export function AsIfPlay({ before, after, from, walk, name, onNext, onClose }: AsIfPlayProps) {
  const { m, acts } = useRoom();
  const target = useTarget();
  const [side, setSide] = useState<"before" | "after">("after");
  useKeys(
    "gameplay",
    {
      flip: () => setSide((s) => (s === "after" ? "before" : "after")),
      option: () => (onNext === undefined ? false : onNext()),
    },
    { facts: [ASIF_FACT] },
  );
  const shown = side === "after" ? after : before;
  const view = useMemo(() => ({ ...m.view, game: shown }), [m.view, shown]);
  return (
    <>
      <LazyPlayer asIf view={view} from={from} walk={walk} target={target} readShell={acts.readShell} keepWalk={NO_KEEP} live={acts.live} onKept={() => undefined} onExit={onClose} />
      <div className={x.flip} role="status" aria-label={`playing ${side === "after" ? name : "the game as it is"}`}>
        <Chip label="X" value={side === "after" ? name : "as it is"} tone={side === "after" ? "cyan" : "neutral"} casing="lower" onPress={() => setSide((s) => (s === "after" ? "before" : "after"))} name={`flip to ${side === "after" ? "the game as it is" : name}`} />
        {onNext !== undefined && <Chip label="O" value="next option" casing="lower" onPress={onNext} />}
      </div>
    </>
  );
}
