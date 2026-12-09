// THE PICTURE BANK'S WIRE (spark dating-sim WP-0, 2026-12-09). Owner: "Even without hardcoded scenarios many players can
// reach same or similar scenes. For cost management we may want to prevent duplications and reuse existing images." Every
// picture a game draws for play is filed with a SHOT CARD; a new moment first looks for a filed picture whose hard fields
// equal its own, ranks the rest by words, and a seat turn confirms the best (lib/games/bank.ts). A hit reuses; a miss
// draws and files. One bank per game, behind an interface a hosted service implements later.
//
// Pure, no zod: the door is ./gameBank.schema.ts.

export const FRAMINGS = ["wide", "two", "close"] as const;
export type Framing = (typeof FRAMINGS)[number];
export const SHOT_TIMES = ["day", "dusk", "night"] as const;
export type ShotTime = (typeof SHOT_TIMES)[number];

export const BANK_MAX = { action: 120, prompt: 4000, entries: 5000, candidates: 3 } as const;

/** What a picture shows, as the bank matches it. `roleIds` sorted; `pose` the foreground role's. */
export type ShotCard = {
  readonly locationId: string;
  readonly roleIds: readonly string[];
  readonly pose?: string;
  readonly framing: Framing;
  readonly time?: ShotTime;
  readonly weather?: string;
  readonly action: string;
};

export type BankEntry = {
  /** `b-<n>`. */
  readonly id: string;
  readonly blobSha: string;
  readonly shot: ShotCard;
  readonly prompt: string;
  readonly at: string;
  /** Times a moment reused it (the draw that filed it is not one). */
  readonly uses: number;
  /** Drawn for the prepared set before play, or for a live moment during it. */
  readonly from: "prepared" | "live";
};

export const BANK_ENTRY_RE = /^b-[0-9]{1,6}$/;

/** What the bank saved: hits, draws, and the draw time the hits did not spend (DRAW_SECONDS a hit, illustrative). */
export type BankStats = { readonly hits: number; readonly draws: number; readonly misses: number; readonly savedSeconds: number };

export type Bank = { readonly slug: string; readonly entries: readonly BankEntry[]; readonly stats: BankStats };

export const EMPTY_STATS: BankStats = { hits: 0, draws: 0, misses: 0, savedSeconds: 0 };

/** The hard fields as one key: two shots can only share a picture when their keys are equal. */
export function hardKey(s: ShotCard): string {
  return [s.locationId, [...s.roleIds].sort().join("+"), s.framing, s.time ?? "-"].join("|");
}

/** Entries with `shot`'s hard key, best word match first, each with its score (0..1). At most BANK_MAX.candidates. */
export function rankShots(shot: ShotCard, entries: readonly BankEntry[]): readonly { readonly entry: BankEntry; readonly score: number }[] {
  void shot;
  void entries;
  return []; // WP-C
}
