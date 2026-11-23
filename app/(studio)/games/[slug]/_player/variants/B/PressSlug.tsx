"use client";

// THE PRINTER'S SLUG UNDER THE PAGE (player B): outside the trim, in the studio's mono, where the sheet is - screen,
// line, page - and the owner's tools: one page back, again from the screen it was opened on, from the game's start,
// the voice, and the errata slip with the path and the flags.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import type { PlayerActs, PlayerState } from "../../types.ts";
import b from "./playerB.module.css";

export function PressSlug({ player, acts, errataId }: { readonly player: PlayerState; readonly acts: PlayerActs; readonly errataId: string }) {
  const s = player.screen;
  const lines = s.lines.length;
  return (
    <div className={b.slug} role="toolbar" aria-label="Owner">
      <span className={b.where}>
        <b>{s.id}</b>
        <span>
          line <b>{Math.min(player.line + 1, lines)}</b>/{lines}
        </span>
        <span>
          page <b>{player.walk.length}</b>
        </span>
        {!player.reached && <span className={b.unreached}>not reached from the start</span>}
      </span>
      <Button label="back" size="sm" disabled={player.walk.length < 2} onPress={acts.back} />
      <Button label={`again from ${player.from}`} size="sm" onPress={acts.restart} />
      <Button label="start over" size="sm" onPress={acts.startOver} />
      <Toggle label="voice" on={player.voice.on} onToggle={() => acts.toggleVoice()} />
      <Toggle label="errata" on={player.drawerOpen} onToggle={() => acts.toggleDrawer()} controls={errataId} {...(player.changed.size > 0 ? { count: player.changed.size } : {})} />
    </div>
  );
}
