// HOW A SCREEN IS STAGED (spark game-engine E1-1): closed presets, never free code, so a game from any author - the
// agent, the owner, later a model during play - can only ask for what the player knows how to draw.
//
// Music and weather RESOLVE: the screen's own, else its location's, else none. They never depend on the path taken, so
// merged branches, back and a loaded save all agree.

export const ENTERS = ["cut", "dissolve", "fade", "wipe", "push"] as const;
export type Enter = (typeof ENTERS)[number];
export const MOTIONS = ["still", "push-in", "pull-out", "pan-left", "pan-right", "drift"] as const;
export type Motion = (typeof MOTIONS)[number];
export const MOODS = ["none", "night", "memory", "danger", "dream"] as const;
export type Mood = (typeof MOODS)[number];
export const WEATHERS = ["none", "rain", "snow", "dust", "embers", "petals"] as const;
export type Weather = (typeof WEATHERS)[number];
export const POSES = ["neutral", "glad", "angry", "afraid", "sad", "surprised", "sly", "tired"] as const;
export type Pose = (typeof POSES)[number];
export const LINE_BEATS = ["shake", "flash", "zoom"] as const;
export type LineBeat = (typeof LINE_BEATS)[number];

/** A screen's `music` that silences its location's. */
export const NO_MUSIC = "none";

export type Staging = {
  readonly enter?: Enter;
  readonly motion?: Motion;
  readonly mood?: Mood;
  readonly weather?: Weather;
  /** A Track id of kind `music`, or NO_MUSIC. */
  readonly music?: string;
  /** A Track id of kind `sfx`, played on arrival. */
  readonly sfx?: string;
};

export const TRACK_KINDS = ["music", "sfx"] as const;
export type TrackKind = (typeof TRACK_KINDS)[number];

/** One piece of sound the game carries, its bytes in the blob store. */
export type Track = {
  readonly id: string;
  readonly name: string;
  readonly kind: TrackKind;
  readonly blobSha: string;
  readonly seconds: number;
  /** The loop's two ends, in seconds; absent = the whole track. */
  readonly loopFrom?: number;
  readonly loopTo?: number;
  readonly gainDb?: number;
  /** The kept take it was copied from. */
  readonly takeId?: string;
};

export const STAGING_MAX = { tracks: 64, timerMin: 5, timerMax: 60 } as const;

type Staged = { readonly staging?: Staging };
type Place = { readonly music?: string; readonly weather?: Weather };

/** The music track a screen plays, or undefined for silence. */
export function musicOf(s: Staged, at: Place | undefined): string | undefined {
  const m = s.staging?.music ?? at?.music;
  return m === NO_MUSIC ? undefined : m;
}

export function weatherOf(s: Staged, at: Place | undefined): Weather {
  return s.staging?.weather ?? at?.weather ?? "none";
}
