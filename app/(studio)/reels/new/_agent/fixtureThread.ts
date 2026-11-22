// THE SCRIPTED NEW-REEL THREAD (WP-C) - shown on the fixture side (GRAVITONE_PRODUCE_SIDE=fixture) or when the URL says
// `?chat=fixture`: the specimen cx captures (`reels-new`). It holds every piece kind (prose, a draft proposal already
// accepted, a moodboard proposal accepted, the moodboard's image turn, a create proposal still open) and a last
// message still waiting on its answer. Nothing here is filed. Its images are real frames of the fixture reels
// (public/fixtures/reels/<slug>/poster.jpg), standing in for blobs this side does not hold.

import type { AgentTurn, Draft, MoodImage, ReelChatTurn, UserTurn } from "./kinds.ts";
import { EMPTY_DRAFT } from "./kinds.ts";

const AT = "2026-11-22T18:";
const sha = (c: string): string => c.repeat(64);

const IMAGES: readonly MoodImage[] = [
  { sha: sha("a"), mime: "image/png", technique: "t2", n: 1 },
  { sha: sha("b"), mime: "image/png", technique: "t2", n: 2 },
  { sha: sha("c"), mime: "image/png", technique: "t2", n: 3 },
];

/** The fixture's stand-in pictures, by the sha the image piece names. */
export const FIXTURE_IMAGE_SRC: Readonly<Record<string, string>> = {
  [sha("a")]: "/fixtures/reels/empires/poster.jpg",
  [sha("b")]: "/fixtures/reels/the-strait/poster.jpg",
  [sha("c")]: "/fixtures/reels/towers-of-light/poster.jpg",
};

const CARS = {
  title: "Who built the world's cars, 1950–2023",
  hook: "Which country built the most cars?",
  path: "The US leads from 1950, Japan overtakes it in 1980, the US is back on top in 1994, and China takes the lead in 2009 and pulls away",
  plan: "OICA production statistics 1999–2023 (free to reuse with attribution) joined to Ward's World Motor Vehicle Data before 1999; one row per country per year, passenger cars.",
  gate: { steps: 74, onScreen: 8, leadChanges: 3, overtakes: 21, events: 7 },
} as const;

const filled: Draft = { ...CARS, slug: "", pick: IMAGES[1] ?? { sha: sha("b"), mime: "image/png", technique: "t2", n: 2 } };
const drafted: Draft = { title: CARS.title, hook: CARS.hook, path: CARS.path, slug: "", plan: CARS.plan, gate: CARS.gate };

const user = (id: string, min: string, draft: Draft, text?: string, answer?: UserTurn["answer"]): UserTurn => ({
  id, from: "user", at: `${AT}${min}:00.000Z`, here: { draft }, ...(text === undefined ? {} : { text }), ...(answer === undefined ? {} : { answer }),
});
const agent = (id: string, min: string, replyTo: string | undefined, pieces: AgentTurn["pieces"]): AgentTurn => ({
  id, from: "agent", at: `${AT}${min}:30.000Z`, ...(replyTo === undefined ? {} : { replyTo }), pieces,
});

export function fixtureReelThread(): ReelChatTurn[] {
  return [
    user("fx-u1", "01", EMPTY_DRAFT, "a race of the countries that build the most cars"),
    agent("fx-a1", "01", "fx-u1", [
      { kind: "text", text: "Car output by country has three lead changes since 1950 and a licensed series for most of it. The hook stays a question; the answer is the last frame." },
      { kind: "proposal", proposal: { id: "fx-p-draft", verb: "draft", input: CARS, why: "three lead changes, one licensed source from 1999" } },
    ]),
    user("fx-u2", "02", drafted, undefined, { proposal: "fx-p-draft", outcome: "accepted" }),
    user("fx-u3", "03", drafted, "what could it look like"),
    agent("fx-a2", "03", "fx-u3", [{ kind: "proposal", proposal: { id: "fx-p-mood", verb: "moodboard", input: { technique: "t2" }, why: "three looks for the race before the table exists" } }]),
    user("fx-u4", "03", drafted, undefined, { proposal: "fx-p-mood", outcome: "accepted" }),
    agent("mb-rn-fx01-20261122-1", "06", undefined, [{ kind: "image", images: IMAGES, job: "job:reel-moodboard:rn-fx01-20261122:1" }]),
    user("fx-u5", "07", filled, "the second one, colder, and the clock bigger"),
    agent("fx-a3", "07", "fx-u5", [
      { kind: "text", text: "The second look holds. The table comes first: the research turn sources it, and the gate is measured on real rows, not on this estimate." },
      { kind: "proposal", proposal: { id: "fx-p-create", verb: "create", input: {}, why: "the idea passes; research is the next step" } },
    ]),
    user("fx-u6", "08", filled, "and keep trucks out of it"),
  ];
}
