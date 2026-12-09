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
  return [placeKey(s), s.time ?? "-"].join("|");
}

const placeKey = (s: ShotCard): string => [s.locationId, [...s.roleIds].sort().join("+"), s.framing].join("|");

/** Whether a filed picture may stand for `shot`: the same place, people and framing, and no clash of time - a time missing
 *  on either side is no clash. Prepared pictures carry no time (the game has no source for one) while the world's writer
 *  stamps one on every live shot, so an exact hard key would never let a prepared picture serve a live scene. */
export function canShare(shot: ShotCard, filed: ShotCard): boolean {
  return placeKey(shot) === placeKey(filed) && (shot.time === undefined || filed.time === undefined || shot.time === filed.time);
}

// THE WORD RANK. Crude on purpose, as packages/kernel/src/characters/match.ts is (copied, not imported: the domain sits
// under the kernel): words of three letters and more, a few stop words out, a plural, a verb ending and a final e folded.
// The action's overlap (shared stems over all stems) carries most of the score; an equal pose and an equal weather each
// add a little. The seat turn confirms the best few - the rank only decides which few it is shown.

const STOP: ReadonlySet<string> = new Set("the and with for who that this her his she him their they from into over under very has have had was were are not but out one two of in on at to is it as by".split(" "));
const ACTION_WEIGHT = 0.8;
const POSE_BONUS = 0.1;
const WEATHER_BONUS = 0.1;

function stem(w: string): string {
  if (w.length <= 3) return w;
  const bare = w.length > 4 ? w.replace(/(ing|ed)$/, "") : w;
  const single = bare.replace(/s$/, "");
  return single.length > 3 ? single.replace(/e$/, "") : single;
}

/** An action's word stems. */
export function actionStems(action: string): ReadonlySet<string> {
  const words = action
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
  return new Set(words.map(stem));
}

const same = <T>(a: T | undefined, b: T | undefined): boolean => a !== undefined && a === b;

/** How well a filed shot fits a new one with the same hard key, 0..1. */
export function shotScore(shot: ShotCard, filed: ShotCard): number {
  const a = actionStems(shot.action);
  const b = actionStems(filed.action);
  const union = new Set([...a, ...b]).size;
  const shared = [...a].filter((w) => b.has(w)).length;
  const words = union === 0 ? 0 : shared / union;
  return ACTION_WEIGHT * words + (same(shot.pose, filed.pose) ? POSE_BONUS : 0) + (same(shot.weather, filed.weather) ? WEATHER_BONUS : 0);
}

/** Entries that can stand for `shot` (canShare), best word match first, each with its score (0..1). At most BANK_MAX.candidates. Ties go
 *  to the entry used most, then the lower id, so a lookup is repeatable. */
export function rankShots(shot: ShotCard, entries: readonly BankEntry[]): readonly { readonly entry: BankEntry; readonly score: number }[] {
  const n = (id: string): number => Number(id.slice(2));
  return entries
    .filter((e) => canShare(shot, e.shot))
    .map((entry) => ({ entry, score: shotScore(shot, entry.shot) }))
    .sort((x, y) => y.score - x.score || y.entry.uses - x.entry.uses || n(x.entry.id) - n(y.entry.id))
    .slice(0, BANK_MAX.candidates);
}
