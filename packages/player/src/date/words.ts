import type { Suggestion, Tone } from "@gt/domain/gameHeart";

import type { Reaction } from "./heart.ts";

// THE DATE SCENE'S WORDS (spark dating-sim WP-D), in one place like ../words.ts and ../live/words.ts, so they can be
// translated once. Her words and the story's are never here: they come from the game and the live seam.

export const TONE_WORD: Readonly<Record<Tone, string>> = { bold: "bold", warm: "warm", playful: "playful" };

/** Before her first answer brings suggestions of her own: three openers in the player's voice, one per tone. */
export const OPENERS: readonly Suggestion[] = [
  { tone: "bold", text: "I had to come over and say hello." },
  { tone: "warm", text: "Is this a good moment?" },
  { tone: "playful", text: "I promise I'm not lost." },
];

export const DATE = {
  /** What the player may type in one turn (lib/games/live.ts LIVE_ASK_MAX). */
  max: 240,
  place: (name: string): string => `Say something to ${name}`,
  ownName: (name: string): string => `Say to ${name} in your own words`,
  sayTo: (name: string): string => `Say to ${name}`,
  send: "↵",
  sendName: "Say it",
  read: "Read",
  answering: (name: string): string => `${name} is answering`,
  waiting: "…",
  beats: "Beats",
  faceName: (name: string, pose: string | undefined): string => (pose === undefined ? name : `${name}, ${pose}`),
  painting: "Picture on its way",
  goOn: "Go on",
  back: (beat: string): string => `Back to ${beat}`,
  again: "Again",
} as const;

export const REACTION: Readonly<Record<Exclude<Reaction, "read">, { readonly mark: string; readonly name: (who: string) => string }>> = {
  loved: { mark: "♥", name: (who) => `${who} loved this` },
  liked: { mark: "☺", name: (who) => `${who} liked this` },
};
