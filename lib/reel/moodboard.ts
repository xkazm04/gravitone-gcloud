// A NEW REEL'S MOODBOARD PROMPTS (WP-C, 2026-11-22) - the three GPT Image prompt techniques of the 2026-11-22 bake-off
// (scratchpad concepts.mts, run over the existing reels through pipeline/trailer/codex.mts), for a draft that has no
// film yet. Pure: no fs, so a test reads every prompt.
//
//   t1  a prose brief: the title, the question, the visual idea and the moment, then what a finished frame holds
//   t2  a structured spec: one labelled line per constraint (TITLE, QUESTION, CORE METAPHOR, MOMENT, FORMAT, ...)
//   t3  from a reference frame: the attached image re-imagined as a stronger frame of the same video. A new reel has
//       no frame of its own, so its reference is the person's pick from an earlier moodboard; without one, t3 is
//       refused and the caller says so.
//
// A MOODBOARD IS A LOOK REFERENCE, NEVER A FRAME OF THE FILM. The film's every frame is drawn by a page from a sourced
// table (the /reel skill: no image model); a picture here only argues for a palette, a type face and a metaphor.
// The model invents the names and numbers it draws, so nothing downstream may read one as data.

export const MOODBOARD_TECHNIQUES = ["t1", "t2", "t3"] as const;
export type MoodboardTechnique = (typeof MOODBOARD_TECHNIQUES)[number];

/**
 * The technique a moodboard uses when the request names none. The owner's bake-off verdict decides it (2026-11-22:
 * t1 / t2 / t3 drawn over every existing reel, foundry-out/reel-concepts/); the Director sets it here.
 */
export const MOODBOARD_DEFAULT: MoodboardTechnique = "t2";

/** Images one moodboard request makes: three variations of one technique. */
export const MOODBOARD_IMAGES = 3;

/** What the prompts read of a draft. `moment` is the turning point the film builds to, when the draft names one. */
export type MoodboardDraft = { readonly title: string; readonly hook: string; readonly path: string; readonly moment?: string; readonly fonts?: string };

/** One variation per image: the same reel at three points of its race, so the three differ by more than a seed. */
const VARIATIONS: readonly string[] = [
  "Variation 1 of 3: early in the race, the field still bunched, the clock near its start.",
  "Variation 2 of 3: the turning point, the lead about to change hands.",
  "Variation 3 of 3: late in the race, one leader clear, the clock near its end.",
];

const squash = (s: string): string => s.trim().replace(/\s+/g, " ");
/** The first two sentences: t2's CORE METAPHOR line. */
const firstTwo = (s: string): string => squash(s).split(/(?<=\.)\s/).slice(0, 2).join(" ");

function t1(d: MoodboardDraft): string {
  const moment = d.moment === undefined || d.moment.trim() === "" ? "" : ` The frame shows the story's turning point: ${squash(d.moment)}`;
  return `Design one frame from a narration-free data-visualization video (a "stat reel") titled "${d.title}". The question it answers: ${d.hook} The visual idea: ${squash(d.path)}${moment} It must read as a finished frame of an animated chart: a year or date clock, ranked entities with names and values in clean legible type, the leader emphasised, a clear single focal point, rich but restrained art direction. Real place and entity names only; no invented logos, no people.`;
}

function t2(d: MoodboardDraft): string {
  const moment = d.moment === undefined || d.moment.trim() === "" ? "mid-race, the lead about to change" : squash(d.moment);
  const fonts = d.fonts === undefined || d.fonts.trim() === "" ? "one condensed display face for the clock, one clean sans for labels" : squash(d.fonts);
  return [
    `Make one frame of a data-visualization video. Follow this spec exactly.`,
    `TITLE: ${d.title}`,
    `QUESTION: ${d.hook}`,
    `CORE METAPHOR: ${firstTwo(d.path)}`,
    `MOMENT: ${moment}`,
    `FORMAT: 16:9 landscape, a single still from an animated chart, not a poster, not an infographic sheet.`,
    `MUST SHOW: a large date/year clock; 5-8 ranked entities, each with a short name label and a numeric value; the leader highlighted; a small source line at the bottom.`,
    `TYPE: ${fonts}; text must be crisp and correctly spelled.`,
    `LOOK: cinematic lighting, a restrained palette of 3-4 colours plus neutrals, depth and texture, generous margins.`,
    `AVOID: people, logos, watermarks, gibberish text, more than 8 labels, UI chrome.`,
  ].join("\n");
}

function t3(d: MoodboardDraft): string {
  return `The attached image is the current frame of a narration-free data-visualization video titled "${d.title}" (${d.hook}). Re-imagine it as a stronger frame of the same video: keep its subject, its data metaphor and the kind of chart it is, but improve composition, lighting, depth, typography and finish so it would stop a viewer scrolling. Keep names and numbers legible and plausible; no people, no logos.`;
}

const BY: Readonly<Record<MoodboardTechnique, (d: MoodboardDraft) => string>> = { t1, t2, t3 };

/** One technique's prompt for a draft, without a variation line: the bake-off's prompt exactly. */
export const techniquePrompt = (draft: MoodboardDraft, technique: MoodboardTechnique): string => BY[technique](draft);

/**
 * The MOODBOARD_IMAGES prompts of one request: the technique's prompt, each with its variation line. t3 takes a
 * reference image; `hasReference` false refuses it in one sentence (a string) rather than drawing without one.
 */
export function moodboardPrompts(draft: MoodboardDraft, technique: MoodboardTechnique = MOODBOARD_DEFAULT, hasReference = false): readonly string[] | string {
  if (technique === "t3" && !hasReference) return "t3 draws from a reference frame: pick an image from an earlier moodboard first";
  const base = techniquePrompt(draft, technique);
  return VARIATIONS.slice(0, MOODBOARD_IMAGES).map((v) => `${base}\n${v}`);
}
