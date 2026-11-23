"use client";

// THE PROJECTOR'S COUNTER (variant A, CINEMA): one quiet row under the screen - where the reel is (the screen, its
// line, the take sounding or why none does, the step), and the three acts a player reaches for: back, the voice, and
// the edit bay. Everything else the owner needs waits in the bay.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import type { PlayerProps } from "../../types.ts";
import t from "./transport.module.css";

export const BAY_ID = "player-a-bay";

function TakeChip({ player }: Pick<PlayerProps, "player">) {
  const l = player.screen.lines[player.line];
  if (l === undefined) return null;
  if (player.voice.playing === l.id) return <Chip label="take" tone="emerald" dot casing="lower" />;
  if (l.take !== undefined && player.voice.unheard.has(l.id)) return <Chip label="take would not play" tone="rose" casing="lower" />;
  if (l.take !== undefined) return <Chip label={player.voice.on ? "take" : "take, voice off"} casing="lower" />;
  return <Chip label={l.taken ? "take not here" : "no take"} ghost casing="lower" />;
}

export function Transport({ player, acts }: Pick<PlayerProps, "player" | "acts">) {
  const s = player.screen;
  const dead = player.linesDone && s.ending === undefined && s.choices.length === 0;
  return (
    <div className={t.row}>
      <span className={t.slate}>
        <b className={t.id}>{s.id}</b>
        <span className={t.title}>{s.title}</span>
      </span>
      {s.lines.length > 0 && <Tally value={Math.min(player.line + 1, s.lines.length)} of={s.lines.length} label="lines" />}
      <TakeChip player={player} />
      <Tally value={player.walk.length} label="steps" />
      {dead && <Chip label="no choices and no ending" tone="rose" casing="lower" />}
      <span className={t.acts}>
        <Button label="back" size="sm" disabled={player.walk.length < 2} shortcut={{ mode: "gameplay", verb: "back" }} onPress={acts.back} />
        <Toggle label="voice" on={player.voice.on} onToggle={() => acts.toggleVoice()} />
        <Toggle label="edit bay" on={player.drawerOpen} onToggle={() => acts.toggleDrawer()} controls={BAY_ID} shortcut={{ mode: "gameplay", verb: "drawer" }} />
      </span>
    </div>
  );
}
