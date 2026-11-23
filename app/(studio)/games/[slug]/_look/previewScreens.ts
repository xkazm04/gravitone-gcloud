// WHAT A LOOK MONITOR STANDS ON BEFORE ANYTHING IS DRAWN (spark games S3 WP-L4), pure - the new game's Look step
// (../../new/LookStep.tsx), and the room's Look department on a game with no screen (./LookHost.tsx). A new game has
// no screen drawn - often no screen
// at all - so the HUD is previewed over what honestly exists. A screen of the outline keeps its own line and choices;
// one not drawn shows the art sample in its place when one is drawn (named on the monitor's bar), else a flat ground
// in the HUD's colours. With no outline yet, one screen stands for the picked concept: its title, and its premise's
// first sentence as the narrator's line - words the agent wrote, never a made-up line or a stock picture.
import { NARRATOR } from "@gt/domain/game";

import { pictureUrl, type RoomLook, type RoomView } from "../../_port/types.ts";
import { playView, type PlayScreen } from "../_player/playView.ts";

/** The id the concept's stand-in screen takes on the monitor. */
export const CONCEPT_SCREEN = "concept";

export type StepScreens = {
  readonly screens: ReadonlyMap<string, PlayScreen>;
  readonly start: string;
  /** The art style whose sample stands in for a screen not drawn. */
  readonly sampled?: string;
};

/** A premise's first sentence. */
export const firstSentence = (text: string): string => /^.*?[.!?](?=\s|$)/s.exec(text.trim())?.[0] ?? text.trim();

/** The sample a screen not drawn shows: the picked art style's, else the first drawn. */
function sampleOf(look: RoomLook): { readonly name: string; readonly url: string } | undefined {
  const withUrl = look.art.flatMap((a) => {
    const url = a.sample?.url === undefined ? undefined : pictureUrl(a.sample);
    return url === undefined ? [] : [{ id: a.id, name: a.name, url }];
  });
  return withUrl.find((a) => a.id === look.pickedArt) ?? withUrl[0];
}

export function stepScreens(view: RoomView, look: RoomLook): StepScreens {
  const sample = sampleOf(look);
  const sampled = sample === undefined ? {} : { sampled: sample.name };
  const pv = playView(view);
  if (pv.screens.length > 0) {
    const screens = new Map(pv.screens.map((s): [string, PlayScreen] => [s.id, s.picture !== undefined || sample === undefined ? s : { ...s, picture: sample.url }]));
    return { screens, start: view.game.start ?? pv.screens[0]?.id ?? CONCEPT_SCREEN, ...sampled };
  }
  const c = view.game.concepts.find((x) => x.picked === true) ?? view.game.concepts[0];
  const line = c === undefined ? [] : [{ id: "premise", roleId: NARRATOR, speaker: "Narrator", narrator: true, text: firstSentence(c.premise), taken: false }];
  const screen: PlayScreen = { id: CONCEPT_SCREEN, title: c?.title ?? view.game.title, happens: c?.premise ?? "", place: "", roleIds: [], beat: 0, act: 1, drawn: false, lines: line, choices: [], ...(sample === undefined ? {} : { picture: sample.url }) };
  return { screens: new Map([[CONCEPT_SCREEN, screen]]), start: CONCEPT_SCREEN, ...sampled };
}
