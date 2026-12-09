// A GAME'S MECHANICS (spark game-mechanics, 2026-12-09). The owner's doctrine: every mechanic is a per-game plugin
// the designer switches on and tunes in the studio, from this one registry; a template switches several on at once.
// A mechanic switched off is its key ABSENT from `Game.mechanics`, never `false` and never an empty object.
//
// What each mechanic draws on lives in the game itself (./game.ts): `Flag.show` / `Flag.about` for counters and trust,
// `Choice.check` for checks, `Screen.live` for live moments. The mechanic only says whether they are played and how.
// With a mechanic off, its data stays and plays plainly: a check is a plain choice (its success), a live screen shows its
// choices, a shown flag is not drawn.
//
// No zod here: the player imports this file for chanceOf/rollOf/oddsWord. The door is ./gameMechanics.schema.ts.


/** One hidden value the courted role keeps (mechanics `heart`, ./gameHeart.ts). */
export type HeartValue = {
  readonly id: string;
  readonly name: string;
  readonly max: number;
  /** What the value means, in the designer's words, sent to the model beside its name ("she wants to know who he is: he
   *  says something true about himself"). A name alone is read the model's way: "curiosity" was read as curiosity about
   *  him, and the attentive player who only asked about her never moved it (night-ferry trial, 2026-12-09). */
  readonly what?: string;
};

export const DEFAULT_HEART_VALUES: readonly HeartValue[] = [
  { id: "interest", name: "Interest", max: 6, what: "she likes the person: they are good company, honest, worth her time" },
  { id: "comfort", name: "Comfort", max: 6, what: "she feels at ease with them: no pressure, no performance, she can be herself" },
  { id: "curiosity", name: "Curiosity", max: 6, what: "she wants to know more about them: they show something real of their own" },
];

export const MECHANIC_IDS = ["counters", "trust", "checks", "flowchart", "live", "heart", "world"] as const;
export type MechanicId = (typeof MECHANIC_IDS)[number];
export const DICE = ["2d6", "d20", "d100"] as const;
export type Dice = (typeof DICE)[number];
/** How a check's chance is shown: "58%", a band's word, or nothing. */
export const ODDS = ["exact", "words", "hidden"] as const;
export type Odds = (typeof ODDS)[number];

/** `upTo` is a chance 0..1; bands ascend and the last is 1. A chance takes the first band whose `upTo` it does not pass. */
export type OddsBand = { readonly upTo: number; readonly word: string };

export type GameMechanics = {
  readonly counters?: { readonly notices: boolean };
  readonly trust?: { readonly notices: boolean };
  readonly checks?: { readonly dice: Dice; readonly odds: Odds; readonly bands: readonly OddsBand[] };
  readonly flowchart?: { readonly marks: boolean; readonly playFrom: boolean };
  /** `turnsMax` is the default a new live screen gets; each screen holds its own. */
  readonly live?: { readonly turnsMax: number };
  /** The courted role's hidden values (./gameHeart.ts); the flags carry them. */
  readonly heart?: { readonly values: readonly HeartValue[] };
  /** Scenes written live between authored landmarks (./gameWorld.ts); `paintsPerRun` caps a run's live draws. */
  readonly world?: { readonly paintsPerRun: number };
};

/** Band count; a band word and live turns are budgeted with the game's texts (GAME_MAX.bandWord, GAME_MAX.liveTurns). */
export const MECHANICS_MAX = { bandsMin: 2, bandsMax: 5 } as const;

/** One row per mechanic: words for the studio and its defaults. The studio renders params generically from this. */
export type MechanicDef<K extends MechanicId> = {
  readonly id: K;
  readonly name: string;
  /** About the play, at most 12 words. */
  readonly what: string;
  readonly defaults: NonNullable<GameMechanics[K]>;
};

export const DEFAULT_BANDS: readonly OddsBand[] = [
  { upTo: 0.34, word: "desperate" },
  { upTo: 0.67, word: "risky" },
  { upTo: 1, word: "likely" },
];

export const MECHANICS: { readonly [K in MechanicId]: MechanicDef<K> } = {
  counters: { id: "counters", name: "Counters", what: "Chosen flags show as lamps, counts or words; changes are noticed.", defaults: { notices: true } },
  trust: { id: "trust", name: "Trust", what: "Each character keeps a trust meter the player's choices move.", defaults: { notices: true } },
  checks: { id: "checks", name: "Checks", what: "Some choices roll dice against a target; a fail leads elsewhere.", defaults: { dice: "2d6", odds: "words", bands: DEFAULT_BANDS } },
  flowchart: { id: "flowchart", name: "Flowchart", what: "After an ending, a map of seen routes to play from.", defaults: { marks: true, playFrom: true } },
  live: { id: "live", name: "Live", what: "The player questions a character in their own words.", defaults: { turnsMax: 4 } },
  heart: { id: "heart", name: "Heart", what: "She keeps hidden feelings; she agrees or refuses for her reasons.", defaults: { values: DEFAULT_HEART_VALUES } },
  world: { id: "world", name: "Live world", what: "Scenes between fixed beats are written live while playing.", defaults: { paintsPerRun: 6 } },
};

/** Presets: a name and the mechanics it switches on with params. */
export type MechanicTemplate = { readonly id: string; readonly name: string; readonly what: string; readonly mechanics: GameMechanics };

export const MECHANIC_TEMPLATES: readonly MechanicTemplate[] = [
  {
    id: "detective",
    name: "Detective",
    what: "Clues counted, risky moves rolled, routes mapped.",
    mechanics: { counters: MECHANICS.counters.defaults, checks: { dice: "2d6", odds: "words", bands: DEFAULT_BANDS }, flowchart: MECHANICS.flowchart.defaults },
  },
  {
    id: "relationships",
    name: "Relationships",
    what: "Feelings counted, trust per character, routes mapped.",
    mechanics: { counters: MECHANICS.counters.defaults, trust: MECHANICS.trust.defaults, flowchart: MECHANICS.flowchart.defaults },
  },
  {
    id: "dating",
    name: "Dating",
    what: "Fixed beats, live scenes, her own reasons decide the date.",
    mechanics: { live: MECHANICS.live.defaults, heart: MECHANICS.heart.defaults, world: MECHANICS.world.defaults, flowchart: MECHANICS.flowchart.defaults },
  },
  { id: "classic", name: "Classic", what: "Pure choices, with a map of routes after an ending.", mechanics: { flowchart: MECHANICS.flowchart.defaults } },
];

const FACES: { readonly [D in Dice]: readonly number[] } = { "2d6": [6, 6], d20: [20], d100: [100] };

const unit = (x: number): number => (Number.isNaN(x) ? 0 : Math.min(1, Math.max(0, x)));

/** Exact P(roll + bonus >= target), 0..1: 2d6 by enumeration, a single die in closed form. */
export function chanceOf(dice: Dice, bonus: number, target: number): number {
  const need = Math.ceil(target - bonus);
  if (Number.isNaN(need)) return 0;
  if (dice === "2d6") {
    let hits = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) hits++;
    return hits / 36;
  }
  const faces = dice === "d20" ? 20 : 100;
  return unit((faces + 1 - need) / faces);
}

/** One roll, the dice's raw sum (no bonus); `rng` returns [0, 1). */
export function rollOf(dice: Dice, rng: () => number): number {
  let sum = 0;
  for (const faces of FACES[dice]) sum += Math.min(faces, 1 + Math.floor(unit(rng()) * faces));
  return sum;
}

/** The word of the first band whose `upTo` the chance does not pass; the last band's past it; "" with no bands. */
export function oddsWord(chance: number, bands: readonly OddsBand[]): string {
  for (const b of bands) if (chance <= b.upTo) return b.word;
  return bands.at(-1)?.word ?? "";
}
