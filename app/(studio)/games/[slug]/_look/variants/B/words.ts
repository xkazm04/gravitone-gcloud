// THE GAME'S OWN WORDS FOR A SPECIMEN (look B), pure: a specimen and a proof are set in the game's real lines, never in
// lorem. The display line is the game's title; the dialogue line and the choice are the screen in hand's when it has
// them, else the first screen that does. The proof sheet's screens are the one in hand and five drawn ones spread
// across the game, so a HUD is proofed over its dark plates and its light ones alike.
import type { HudChoice } from "../../HudFrame.tsx";
import type { PlayLine, PlayScreen } from "../../../_player/playView.ts";
import type { PlayerRole } from "../../../_player/types.ts";

export type Said = { readonly speaker?: string; readonly text?: string };

type Roles = ReadonlyMap<string, PlayerRole>;

const spoken = (l: PlayLine, roles: Roles): Said => (l.narrator ? { text: l.text } : { speaker: roles.get(l.roleId)?.name ?? l.speaker, text: l.text });

/** A screen's line for a frame: its first dialogue line, else its first line, else nothing. */
export function saidOn(s: PlayScreen | undefined, roles: Roles): Said {
  const l = s?.lines.find((x) => !x.narrator) ?? s?.lines[0];
  return l === undefined ? {} : spoken(l, roles);
}

/** A screen's choices as a frame draws them, numbered as the keys would take them. */
export function choicesOn(s: PlayScreen | undefined): readonly HudChoice[] {
  return (s?.choices ?? []).map((c, i) => ({
    id: c.id,
    label: c.label,
    key: i + 1,
  }));
}

export type SpecimenWords = {
  readonly display: string;
  readonly said: Said;
  readonly choice?: string;
};

export function specimenWords(title: string, screens: ReadonlyMap<string, PlayScreen>, sel: string, roles: Roles): SpecimenWords {
  const all = [...screens.values()];
  const here = screens.get(sel);
  const talk = here?.lines.some((l) => !l.narrator) === true ? here : all.find((s) => s.lines.some((l) => !l.narrator));
  const pick = here !== undefined && here.choices.length > 0 ? here : all.find((s) => s.choices.length > 0);
  const choice = pick?.choices[0]?.label;
  return {
    display: title,
    said: saidOn(talk ?? here, roles),
    ...(choice === undefined ? {} : { choice }),
  };
}

/** The screen in hand, then up to `n - 1` drawn screens at even steps through the game. */
export function proofScreens(screens: ReadonlyMap<string, PlayScreen>, sel: string, n = 6): readonly PlayScreen[] {
  const here = screens.get(sel);
  const rest = [...screens.values()].filter((s) => s.id !== sel && s.picture !== undefined && s.lines.length > 0);
  const want = n - (here === undefined ? 0 : 1);
  const step = rest.length / Math.max(1, want);
  const picked = Array.from({ length: Math.min(want, rest.length) }, (_, i) => rest[Math.floor(i * step)]).filter((s): s is PlayScreen => s !== undefined);
  return here === undefined ? picked : [here, ...picked];
}
