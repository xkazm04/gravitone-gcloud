import "server-only";

import { fileBlob, type FixtureMedia } from "./fixtureData.ts";

// THE FIXTURE'S ARCHIVED REELS - two `video` items of format `reel`, the shape lib/library/feeds/reel.ts shelves a
// reel in once the retention sweep has taken its masters: the poster as the item's media (an image is its own
// cover) and RECIPE.md as the detail's text. The posters are preset stills git tracks; the recipes are short,
// written in RECIPE.md's own headings, so the detail reads as the real one does.

const AT = "2026-11-20T04:00:00.000Z";

export type FixtureReel = {
  readonly slug: string;
  readonly title: string;
  readonly state: "ratified" | "rejected";
  readonly stage: "released" | "dropped";
  readonly poster: FixtureMedia;
  readonly recipe: string;
  readonly meta: string;
  readonly at: string;
};

const recipe = (title: string, hook: string, stage: string, style: string): string =>
  [
    `# ${title}`,
    "",
    `Hook: ${hook}`,
    `Stage: ${stage}`,
    "",
    "## Render",
    "- pipeline/reel/film-render.mts at 30 fps; desktop 1920x1080 step 1, phone 1080x1920 step 2",
    "",
    "## Bed",
    `- Suno style: ${style}`,
    "",
    "## Archived",
    "- `film-desktop.mp4` 742.1 MB, master-14d",
    "- `film-phone.mp4` 385.2 MB, master-14d",
  ].join("\n");

/** The two reels, their posters registered as fixture blobs. */
export function fixtureReels(): readonly FixtureReel[] {
  return [
    {
      slug: "the-strait",
      title: "The Strait",
      state: "ratified",
      stage: "released",
      poster: fileBlob("/clips/presets/data-neon.jpg", 1280, 720),
      recipe: recipe("The Strait", "Which flag carries the most oil through Hormuz?", "released", "dark ambient pulse, 92 bpm, no vocals"),
      meta: "released · 1.13 GB archived",
      at: AT,
    },
    {
      slug: "towers-of-light",
      title: "Towers of Light",
      state: "rejected",
      stage: "dropped",
      poster: fileBlob("/clips/presets/blueprint.jpg", 1280, 720),
      recipe: recipe("Towers of Light", "Which city built the tallest skyline first?", "dropped", "glassy synth arpeggio, 110 bpm"),
      meta: "dropped · 0.36 GB archived",
      at: AT,
    },
  ];
}
