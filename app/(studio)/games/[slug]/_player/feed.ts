// WHAT THE SCREEN IN HAND FEEDS A TARGET (spark games S3, the console direction), pure: the line up with its speaker
// (a narrator has no name on screen), and once the lines are done the screen's choices - an open one numbered as the keys take it, a
// closed one kept in its place and locked, the way a player meets a gate.
import type { HudChoice } from "../_look/HudFrame.tsx";
import type { PlayerProps } from "./types.ts";

export type Feed = { readonly speaker?: string; readonly text?: string; readonly choices: readonly HudChoice[] };

export function feedOf({ roles, player }: Pick<PlayerProps, "roles" | "player">): Feed {
  const s = player.screen;
  const line = s.lines[player.line];
  const open = new Set(player.offered.map((c) => c.id));
  let n = 0;
  const choices: readonly HudChoice[] = player.linesDone && s.ending === undefined ? s.choices.map((c) => (open.has(c.id) ? { id: c.id, label: c.label, key: ++n } : { id: c.id, label: c.label, locked: true })) : [];
  const speaker = line === undefined || line.narrator ? undefined : (roles.get(line.roleId)?.name ?? line.speaker);
  return { ...(speaker === undefined ? {} : { speaker }), ...(line === undefined ? {} : { text: line.text }), choices };
}
