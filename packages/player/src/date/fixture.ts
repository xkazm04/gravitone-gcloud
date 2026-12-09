import type { Pose } from "@gt/domain/gameStaging";

// THE DATE SCENE'S FIXTURE (spark dating-sim S1, prototype only): one woman, one beat, four exchanges and both endings, so
// the three directions of the live scene are judged on the same talk. Mara and the museum are fixture, not the first
// story (the agent proposes three of those). Nothing here is shown as a number: `warmth` is the hidden heart values folded
// into one, which each direction may only show as a feeling.

export type Tone = "bold" | "warm" | "playful";
export type Suggestion = { readonly tone: Tone; readonly text: string };
export type Turn = {
  readonly say: string;
  readonly pose: Pose;
  readonly suggestions: readonly Suggestion[];
  /** 0..1, hidden: what the heart values add up to after this answer. */
  readonly warmth: number;
  /** The player's line that drew this answer (absent for her opening). */
  readonly asked?: string;
  /** This answer starts a late paint (a new picture for the moment, drawn while the talk goes on). */
  readonly paints?: true;
};
export type Ending = { readonly kind: "yes" | "no"; readonly say: string; readonly pose: Pose; readonly card: string; readonly asked: string; readonly back?: string };

const PIC = "/fixtures/date";
export const DATE_FIXTURE = {
  name: "Mara",
  place: "Restoration studio · after closing",
  beat: "First words",
  beats: ["First sight", "First words", "The second hand", "Connection", "The ask"],
  plate: `${PIC}/plate.jpg`,
  scene: `${PIC}/scene.jpg`,
  faces: { neutral: `${PIC}/face-neutral.jpg`, glad: `${PIC}/face-glad.jpg`, sly: `${PIC}/face-sly.jpg`, tired: `${PIC}/face-tired.jpg` } as Readonly<Partial<Record<Pose, string>>>,
  turns: [
    {
      say: "You're either lost or you're the insurance man. The insurance man knocks.",
      pose: "sly",
      warmth: 0.3,
      suggestions: [
        { tone: "bold", text: "Neither. I followed the only light still on." },
        { tone: "warm", text: "Lost. I'll go if I'm in the way." },
        { tone: "playful", text: "I could be the insurance man. I'll knock next time." },
      ],
    },
    {
      asked: "Lost. I'll go if I'm in the way.",
      say: "Stay. Just don't breathe on her. She's three hundred years old and I've had her for two weeks.",
      pose: "neutral",
      warmth: 0.45,
      suggestions: [
        { tone: "bold", text: "What's wrong with her?" },
        { tone: "warm", text: "Two weeks on one face. You must know her better than anyone." },
        { tone: "playful", text: "Three hundred? She looks great for it." },
      ],
    },
    {
      asked: "What's under the varnish? That corner looks wrong.",
      say: "Ha. Finally, someone asks the right question. A second hand. Somebody painted it out.",
      pose: "glad",
      warmth: 0.7,
      paints: true,
      suggestions: [
        { tone: "bold", text: "Show me." },
        { tone: "warm", text: "Whose hand was it?" },
        { tone: "playful", text: "A scandal. I knew she looked guilty." },
      ],
    },
  ] satisfies readonly Turn[],
  yes: {
    kind: "yes",
    asked: "Whose hand was it?",
    say: "Come back Saturday, when the lamp's fixed and I've slept, and I'll show you whose. Bring coffee. Not the gala kind.",
    pose: "glad",
    card: "Saturday · eight · the side door",
  },
  no: {
    kind: "no",
    asked: "What would she sell for, cleaned up?",
    say: "That's the third time you've asked what she's worth. She isn't for sale, and I'm not much interested in the price of things.",
    pose: "tired",
    card: "She went back to the painting.",
    back: "First words",
  },
} as const satisfies {
  readonly name: string;
  readonly turns: readonly Turn[];
  readonly yes: Ending;
  readonly no: Ending;
  readonly [k: string]: unknown;
};

export const TONE_WORD: Readonly<Record<Tone, string>> = { bold: "bold", warm: "warm", playful: "playful" };
