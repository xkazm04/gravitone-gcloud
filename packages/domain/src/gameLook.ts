// A GAME'S LOOK (spark games S3, P0): how its screens are drawn (the ART STYLE) and how its words sit over them (the
// HUD - subtitles, the speaker's name, the choice buttons). Both are proposals the agent makes in threes and the owner
// picks from; a pick is an id, never a copy.
//
// The HUD is PARAMETRIC, not a picture: a font pairing from a curated bundled set (HUD_FONTS - self-hosted with the
// app, so a game never asks a font CDN at play time), sizes, colours, the panel and button shapes and where they sit.
// The one drawn part is optional - ornament images (a corner, a frame, a button plate) - and absent until drawn,
// because a HUD is complete without them and nothing is drawn unasked.
//
// Wire-ready names, but NOT YET ON THE DOOR: ./game.schema.ts does not admit `look` and the store does not write it.
// The build phase after the owner's pick adds both (the door's budgets beside GAME_MAX). Absent = key omitted.

/** The curated HUD faces, by id. Each is game content (like a picture), never app chrome. */
export const HUD_FONTS = ["cormorant", "fraunces", "baskerville", "zilla", "plex-condensed", "space-grotesk", "caveat", "cinzel"] as const;
export type HudFontId = (typeof HUD_FONTS)[number];

export type HudFontKind = "serif" | "slab" | "sans" | "condensed" | "hand" | "display";

/** What a face is, for the owner choosing one: its family name and its kind. */
export const HUD_FONT_FACTS: Readonly<Record<HudFontId, { readonly name: string; readonly kind: HudFontKind }>> = {
  cormorant: { name: "Cormorant Garamond", kind: "serif" },
  fraunces: { name: "Fraunces", kind: "serif" },
  baskerville: { name: "Libre Baskerville", kind: "serif" },
  zilla: { name: "Zilla Slab", kind: "slab" },
  "plex-condensed": { name: "IBM Plex Sans Condensed", kind: "condensed" },
  "space-grotesk": { name: "Space Grotesk", kind: "sans" },
  caveat: { name: "Caveat", kind: "hand" },
  cinzel: { name: "Cinzel", kind: "display" },
};

export const HUD_PANEL_SHAPES = ["bar", "box", "bubble", "none"] as const;
export type HudPanelShape = (typeof HUD_PANEL_SHAPES)[number];
export const HUD_PANEL_POSITIONS = ["bottom", "top", "side"] as const;
export type HudPanelPosition = (typeof HUD_PANEL_POSITIONS)[number];
export const HUD_CHOICE_SHAPES = ["pill", "plate", "list", "ribbon"] as const;
export type HudChoiceShape = (typeof HUD_CHOICE_SHAPES)[number];
export const HUD_CHOICE_LAYOUTS = ["stack", "row", "grid"] as const;
export type HudChoiceLayout = (typeof HUD_CHOICE_LAYOUTS)[number];

/** `#rrggbb` or `#rrggbbaa`: a game's colour is content, chosen per game, not one of the app's tokens. */
export type HudColor = string;

export type HudColors = {
  readonly subtitle: HudColor;
  readonly speaker: HudColor;
  /** The subtitle panel's ground, alpha included. */
  readonly panel: HudColor;
  readonly choice: HudColor;
  readonly choiceText: HudColor;
  readonly accent: HudColor;
};

/** Type sizes in hundredths of the frame's height, so a HUD reads the same over a thumbnail and over the full screen. */
export type HudScale = { readonly subtitle: number; readonly speaker: number; readonly choice: number };

export type HudPanel = {
  readonly shape: HudPanelShape;
  readonly position: HudPanelPosition;
  /** The panel's width as a share of the frame, 0.3-1. */
  readonly width: number;
};

export type HudChoices = { readonly shape: HudChoiceShape; readonly layout: HudChoiceLayout };

/** One drawn ornament, the way a screen's picture variant is held: its blob, the prompt it was drawn from, when. */
export type HudOrnament = { readonly blobSha: string; readonly prompt: string; readonly at: string };

export type HudOrnaments = { readonly corner?: HudOrnament; readonly frame?: HudOrnament; readonly buttonPlate?: HudOrnament };

export type HudStyle = {
  readonly id: string;
  readonly name: string;
  /** The idea in one line. */
  readonly idea: string;
  readonly fonts: { readonly display: HudFontId; readonly text: HudFontId };
  readonly scale: HudScale;
  readonly colors: HudColors;
  readonly panel: HudPanel;
  readonly choices: HudChoices;
  /** Absent until drawn. */
  readonly ornaments?: HudOrnaments;
};

export type ArtStyle = {
  readonly id: string;
  readonly name: string;
  /** The look in words, as GameConcept.look: medium, palette, era, lens. */
  readonly look: string;
  /** The screen its one sample is drawn of, and the sample's blob; both absent until drawn. */
  readonly sampleScreenId?: string;
  readonly sampleSha?: string;
};

export type GameLook = {
  readonly hud?: readonly HudStyle[];
  readonly art?: readonly ArtStyle[];
  /** A HudStyle id / an ArtStyle id. */
  readonly pickedHud?: string;
  readonly pickedArt?: string;
};
