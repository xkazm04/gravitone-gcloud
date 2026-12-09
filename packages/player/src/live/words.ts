// THE LIVE BOX'S WORDS (spark game-mechanics WP-6), in one place like ../words.ts, so they can be translated once.

export const LIVE = {
  ask: "Ask",
  leave: "Choose",
  goOn: "Go on",
  waiting: "…",
  /** What the player may type in one turn (lib/games/live.ts LIVE_ASK_MAX). */
  max: 240,
  left: (n: number, of: number): string => `${n}/${of}`,
  leftName: (n: number, of: number): string => `${n} of ${of} questions left`,
  askName: (name: string): string => `Ask ${name}`,
} as const;

/** Three short questions to press, for a pad with no keyboard and for anyone stuck for words. The player's own voice. */
export const ASKS: readonly string[] = ["Who are you?", "What happened here?", "What aren't you telling me?"];
