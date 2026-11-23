"use client";

// THE EDIT BAY (variant A, CINEMA): the owner's tools, under the screen like an editor's timeline under the monitor,
// and only when asked (D). The reel so far as frames, each a cut to go back to; where the start flags came from; the
// flags on the frame in hand, editable (seeded from the shortest path), so a gate is tried from both sides; and the
// two re-runs. The path and the flags are ../../OwnerDrawer.tsx's own parts, laid out for a timeline.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";

import { FlagPanel, PathStrip } from "../../OwnerDrawer.tsx";
import type { PlayerProps } from "../../types.ts";
import { BAY_ID } from "./Transport.tsx";
import b from "./bay.module.css";

export function EditBay({ game, screens, player, acts }: Pick<PlayerProps, "game" | "screens" | "player" | "acts">) {
  const choices = player.origin.length - 1;
  return (
    <aside id={BAY_ID} className={b.bay} aria-label="Edit bay">
      <section className={b.reel} aria-label="Reel">
        <CapsHeading
          text="reel"
          tally={{
            value: player.walk.length,
            label: player.walk.length === 1 ? "cut" : "cuts",
          }}
        />
        <PathStrip label="Path walked" walk={player.walk} screens={screens} elsewhere={game.elsewhere} onJump={acts.jump} />
        {player.reached ? (
          <span className={b.origin}>
            flags from the shortest path to {player.from} · {choices} {choices === 1 ? "choice" : "choices"}
          </span>
        ) : (
          <span className={b.origin} data-unreached="">
            no play-through from {game.start ?? "the start"} reaches {player.from} · initial flags
          </span>
        )}
      </section>
      {game.flags.length > 0 && (
        <div className={b.flags}>
          <FlagPanel flags={game.flags} state={player.here.flags} changed={player.changed} onSet={acts.setFlag} />
        </div>
      )}
      <div className={b.acts}>
        <Button label={`again from ${player.from}`} size="sm" shortcut={{ mode: "gameplay", verb: "restart" }} onPress={acts.restart} />
        {game.start !== undefined && game.start !== player.from && <Button label={`start over from ${game.start}`} size="sm" onPress={acts.startOver} />}
      </div>
    </aside>
  );
}
