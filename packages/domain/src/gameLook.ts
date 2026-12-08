// A GAME'S LOOK (spark games S3, P0): how its screens are drawn (the ART STYLE) and how its words sit over them (the
// HUD - subtitles, the speaker's name, the choice buttons). Both are proposals the agent makes in threes and the owner
// picks from; a pick is an id, never a copy.
//
// The HUD is PARAMETRIC, not a picture: a font pairing from a curated bundled set (HUD_FONTS - self-hosted with the
// app, so a game never asks a font CDN at play time), sizes, colours, the panel and button shapes and where they sit.
// The one drawn part is optional - ornament images (a corner, a frame, a button plate) - and absent until drawn,
// because a HUD is complete without them and nothing is drawn unasked.
//
// On the door since WP-L1 (./gameLook.schema.ts, admitted by ./game.schema.ts). The owner's tweak of a proposal is
// stored as a NEW HudStyle naming the proposal as its `parent` ("Brass ledger · tuned"): the proposal itself is never
// rewritten, so the agent's version stays one arm away. Absent = key omitted.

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

/** What the channel editor allows, and so what the door holds: type sizes in hundredths of the frame's height, the
 *  panel's width as a share of the frame. */
export const HUD_BOUNDS = {
  subtitle: { min: 2, max: 5 },
  speaker: { min: 1.4, max: 4 },
  choice: { min: 2, max: 4.6 },
  width: { min: 0.3, max: 1 },
} as const;

/** Whose a HUD or art style is: the fixture's stand-in (never to read as the agent's), the agent's proposal, or the
 *  owner's (a tuned HUD). Stand-ins are written down only as the look a first pick was made among. */
export const LOOK_ORIGINS = ["stand-in", "agent", "owner"] as const;
export type LookOrigin = (typeof LOOK_ORIGINS)[number];

/** The look's budgets: proposals and the owner's tuned copies held at once, and a HUD's idea in characters. */
export const LOOK_MAX = { hud: 24, art: 12, idea: 200 } as const;

/** The highest proposal round a look counts to (HudStyle.round, ArtStyle.round). */
export const LOOK_ROUND_MAX = 999;

/** The name a tuned HUD takes after its proposal's. */
export const HUD_TUNED = " · tuned";

/** The art style that stands for the game's own look, the picked concept's words (the room's `ownArt`). A variant
 *  drawn before any art style was picked carries no `artId` and counts as drawn in it (S3 WP-L4). */
export const OWN_ART = "art-own";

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

/** One drawn ornament, the way a screen's picture variant is held: its blob, the prompt it was drawn from, when.
 *  `dry`: a DRY run's stand-in (no seat turn), never a drawing (WP-L3). */
export type HudOrnament = { readonly blobSha: string; readonly prompt: string; readonly at: string; readonly dry?: true };

/** The three drawn parts, by slot, and their order: a corner piece, a frame edge for 9-slice, a button plate. */
export const HUD_ORNAMENT_SLOTS = ["corner", "frame", "buttonPlate"] as const;
export type HudOrnamentSlot = (typeof HUD_ORNAMENT_SLOTS)[number];

export type HudOrnaments = { readonly corner?: HudOrnament; readonly frame?: HudOrnament; readonly buttonPlate?: HudOrnament };

export type HudStyle = {
  readonly id: string;
  readonly name: string;
  readonly origin: LookOrigin;
  /** Present on the owner's tuned copy: the proposal (a HudStyle with no parent) it was tuned from. */
  readonly parent?: string;
  /** The idea in one line. */
  readonly idea: string;
  readonly fonts: { readonly display: HudFontId; readonly text: HudFontId };
  readonly scale: HudScale;
  readonly colors: HudColors;
  readonly panel: HudPanel;
  readonly choices: HudChoices;
  /** Where the speaker's portrait sits; absent = left, square. */
  readonly portrait?: { readonly side: "left" | "right"; readonly shape: "square" | "round" };
  /** Absent until drawn. */
  readonly ornaments?: HudOrnaments;
  /** The agent's proposal round it came in (1, 2, ...), per kind, stamped by the door's act (WP-L2); absent on a
   *  stand-in and on a tuned copy. */
  readonly round?: number;
};

export type ArtStyle = {
  readonly id: string;
  readonly name: string;
  readonly origin: LookOrigin;
  /** The look in words, as GameConcept.look: medium, palette, era, lens. */
  readonly look: string;
  /** The screen its one sample is drawn of, and the sample's blob; both absent until drawn. */
  readonly sampleScreenId?: string;
  readonly sampleSha?: string;
  /** The sample is a DRY run's stand-in (no seat turn), never a drawing (WP-L3). Absent on a drawn sample. */
  readonly sampleDry?: true;
  /** As HudStyle.round. */
  readonly round?: number;
};

/** The menus around the story as the model drew them for this game: `css` over the engine's own pages (./gameShell.ts). */
export type ShellStyle = {
  readonly id: string;
  readonly name: string;
  readonly origin: LookOrigin;
  /** The idea in one line. */
  readonly idea: string;
  readonly css: string;
  /** As HudStyle.round. */
  readonly round?: number;
};

export type GameLook = {
  /** The screen whose picture the title page wears; absent = the start screen's. */
  readonly title?: { readonly screenId: string };
  readonly hud?: readonly HudStyle[];
  readonly art?: readonly ArtStyle[];
  /** The menus around the story, proposed in threes as the HUD is. */
  readonly shell?: readonly ShellStyle[];
  /** A HudStyle id / an ArtStyle id / a ShellStyle id. Absent pickedShell = the engine's plain shell. */
  readonly pickedHud?: string;
  readonly pickedArt?: string;
  readonly pickedShell?: string;
};
