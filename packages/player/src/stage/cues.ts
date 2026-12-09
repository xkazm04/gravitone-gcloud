import type { Line, Location, Screen } from "@gt/domain/game";
import type { Step } from "@gt/domain/gamePlay";
import type { Prefs } from "@gt/domain/gameSave";
import { musicOf, weatherOf, type Enter, type LineBeat, type Mood, type Motion, type Track, type TrackKind, type Weather } from "@gt/domain/gameStaging";

// WHAT A SCREEN ASKS OF THE STAGE AND THE MIXER (spark game-engine WP-C), decided here and drawn elsewhere.
//
// Two kinds of cue. A STATE - music, weather, mood, the camera's move - belongs to the screen, so it is the same however
// the player got there: walking, back, skip and a loaded save agree. An EVENT - the way the picture comes in, an effect, a
// beat - belongs to arriving, so only play fires it: back, skip and load cut straight to the picture, in silence.
//
// REDUCED MOTION stills what moves: the way in is a cut, no beat fires, the camera and the weather stand still. A mood is a
// colour and an effect is a sound, so both stay.

/** How the player came to a screen or a line. */
export type How = "play" | "back" | "skip" | "load";

export type StageGame = {
  readonly screens: readonly Pick<Screen, "id" | "locationId" | "staging">[];
  readonly locations: readonly Pick<Location, "id" | "music" | "weather">[];
  readonly tracks?: readonly Track[];
};

export type ScreenCues = {
  /** Absent = silence. The mixer leaves a track that already plays untouched (../audio/mixer.ts). */
  readonly music?: Track;
  readonly weather: Weather;
  readonly mood: Mood;
  readonly motion: Motion;
  readonly enter: Enter;
  readonly sfx?: Track;
};

export type LineCues = { readonly beat?: LineBeat; readonly sfx?: Track };

/** Whether moves are off: the player's own word, else the device's. */
export const reducedMotion = (prefs: Pick<Prefs, "motion">, system: boolean): boolean => (prefs.motion === "system" ? system : prefs.motion === "reduced");

const fires = (how: How): boolean => how === "play";

/** A track by id, of the kind asked for. One the game lacks is silence here and a finding in the validator. */
const trackOf = (g: Pick<StageGame, "tracks">, id: string | undefined, kind: TrackKind): Track | undefined => (id === undefined ? undefined : g.tracks?.find((t) => t.id === id && t.kind === kind));

/** The way in. With no screen before it there is nothing to dissolve, wipe or push away: only a fade, from black, is left. */
function enterOf(asked: Enter | undefined, from: Step | undefined): Enter {
  if (asked === undefined) return "cut";
  return from === undefined && asked !== "fade" ? "cut" : asked;
}

/** The cues of arriving at `step`; `from` is the step that was on stage, absent at the start. */
export function cuesFor(g: StageGame, from: Step | undefined, step: Step, how: How, reduced = false): ScreenCues {
  const s = g.screens.find((x) => x.id === step.screen);
  if (s === undefined) return { weather: "none", mood: "none", motion: "still", enter: "cut" };
  const place = g.locations.find((l) => l.id === s.locationId);
  const music = trackOf(g, musicOf(s, place), "music");
  const live = fires(how);
  const sfx = live ? trackOf(g, s.staging?.sfx, "sfx") : undefined;
  return {
    ...(music === undefined ? {} : { music }),
    weather: reduced ? "none" : weatherOf(s, place),
    mood: s.staging?.mood ?? "none",
    motion: reduced ? "still" : (s.staging?.motion ?? "still"),
    enter: live && !reduced ? enterOf(s.staging?.enter, from) : "cut",
    ...(sfx === undefined ? {} : { sfx }),
  };
}

/** What fires as a line comes up. */
export function lineCues(g: Pick<StageGame, "tracks">, line: Pick<Line, "beat" | "sfx">, how: How, reduced = false): LineCues {
  if (!fires(how)) return {};
  const sfx = trackOf(g, line.sfx, "sfx");
  return { ...(line.beat === undefined || reduced ? {} : { beat: line.beat }), ...(sfx === undefined ? {} : { sfx }) };
}
