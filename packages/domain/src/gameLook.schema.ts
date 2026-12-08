import { z } from "zod";

import { parseAt } from "./door.ts";
import type { Result } from "./errors.ts";
import { GAME_MAX } from "./game.ts";
import {
  HUD_BOUNDS,
  HUD_CHOICE_LAYOUTS,
  HUD_CHOICE_SHAPES,
  HUD_FONTS,
  HUD_PANEL_POSITIONS,
  HUD_PANEL_SHAPES,
  LOOK_MAX,
  LOOK_ORIGINS,
  LOOK_ROUND_MAX,
  type ArtStyle,
  type GameLook,
  type HudStyle,
  type ShellStyle,
} from "./gameLook.ts";
import { checkShellCss } from "./gameShell.css.ts";
import { SHELL_MAX } from "./gameShell.ts";

// A GAME'S LOOK ON THE DOOR (spark games S3 WP-L1): the HUD and art-style proposals, the owner's tuned copies and the
// two picks, as ./game.schema.ts admits them under `look`. Faces from the curated set only, colours as hex, shapes and
// places as enums, sizes bounded to what the channel editor allows (HUD_BOUNDS). A drawn ornament or art sample is a
// blob sha, as a screen's picture variant holds one.
//
// Every HUD and art style says whose it is (`origin`): a fixture stand-in, the agent's, or the owner's - a tuned HUD
// is the owner's and nothing else is. What the door refuses: a bad shape, two HUDs (or two art styles) under one id, a
// tuned HUD whose parent is not a proposal held beside it, an origin that disagrees with `parent`, a shell whose
// stylesheet says anything ./gameShell.css.ts does not list. What it admits: a pick naming nothing held - that is a finding
// (./gameValidate.ts `look-dangling-pick`), because a pick is a reference like a choice's target, and the owner's
// acts (lib/games/look.ts) refuse to make one.

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const screenId = z.string().regex(/^s-[0-9]{1,5}$/);
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const at = z.string().min(10).max(40);
const words = (max: number) => z.string().trim().min(1).max(max);

/** `#rrggbb` or `#rrggbbaa`. */
export const HUD_COLOR_RE = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const color = z.string().regex(HUD_COLOR_RE, { message: "a colour is #rrggbb or #rrggbbaa" });
const bounded = (b: { readonly min: number; readonly max: number }) => z.number().finite().min(b.min).max(b.max);
const font = z.enum(HUD_FONTS);
/** The agent's proposal round an item came in (WP-L2): stamped by the act, never the caller's. */
const round = z.number().int().min(1).max(LOOK_ROUND_MAX).optional();

const ornament = z.strictObject({ blobSha: sha, prompt: z.string().min(1).max(4000), at, dry: z.literal(true).optional() });

export const hudStyleSchema = z.strictObject({
  id,
  name: words(GAME_MAX.title),
  origin: z.enum(LOOK_ORIGINS),
  parent: id.optional(),
  idea: words(LOOK_MAX.idea),
  fonts: z.strictObject({ display: font, text: font }),
  scale: z.strictObject({ subtitle: bounded(HUD_BOUNDS.subtitle), speaker: bounded(HUD_BOUNDS.speaker), choice: bounded(HUD_BOUNDS.choice) }),
  colors: z.strictObject({ subtitle: color, speaker: color, panel: color, choice: color, choiceText: color, accent: color }),
  panel: z.strictObject({ shape: z.enum(HUD_PANEL_SHAPES), position: z.enum(HUD_PANEL_POSITIONS), width: bounded(HUD_BOUNDS.width) }),
  choices: z.strictObject({ shape: z.enum(HUD_CHOICE_SHAPES), layout: z.enum(HUD_CHOICE_LAYOUTS) }),
  portrait: z.strictObject({ side: z.enum(["left", "right"]), shape: z.enum(["square", "round"]) }).optional(),
  ornaments: z.strictObject({ corner: ornament.optional(), frame: ornament.optional(), buttonPlate: ornament.optional() }).optional(),
  round,
});

export const artStyleSchema = z.strictObject({
  id,
  name: words(GAME_MAX.title),
  origin: z.enum(LOOK_ORIGINS),
  look: words(GAME_MAX.look),
  sampleScreenId: screenId.optional(),
  sampleSha: sha.optional(),
  sampleDry: z.literal(true).optional(),
  round,
});

/** The stylesheet through its own door; the refusal is that door's sentence, with the line in the sheet. */
const shellCss = z.string().min(1).superRefine((css, ctx) => {
  const r = checkShellCss(css);
  if (!r.ok) ctx.addIssue({ code: "custom", message: r.error.message });
});

export const shellStyleSchema = z.strictObject({
  id,
  name: words(GAME_MAX.title),
  origin: z.enum(LOOK_ORIGINS),
  idea: words(SHELL_MAX.idea),
  css: shellCss,
  round,
});

const unique = (xs: readonly { readonly id: string }[]): boolean => new Set(xs.map((x) => x.id)).size === xs.length;

/** A tuned HUD is the owner's, and only a tuned HUD is. */
const ownerTuned = (hs: readonly { readonly origin: string; readonly parent?: string | undefined }[]): boolean => hs.every((h) => (h.parent !== undefined) === (h.origin === "owner"));

/** Every tuned HUD names a proposal (a HUD with no parent) held in the same list. */
const parentsHeld = (hs: readonly { readonly id: string; readonly parent?: string | undefined }[]): boolean => {
  const proposals = new Set(hs.filter((h) => h.parent === undefined).map((h) => h.id));
  return hs.every((h) => h.parent === undefined || proposals.has(h.parent));
};

export const gameLookSchema = z.strictObject({
  title: z.strictObject({ screenId }).optional(),
  hud: z
    .array(hudStyleSchema)
    .max(LOOK_MAX.hud)
    .refine(unique, { message: "two HUD styles share one id" })
    .refine(parentsHeld, { message: "a tuned HUD names a parent that is not a proposal held beside it" })
    .refine(ownerTuned, { message: "a HUD is the owner's (origin owner) exactly when it is tuned from a proposal" })
    .optional(),
  art: z.array(artStyleSchema).max(LOOK_MAX.art).refine(unique, { message: "two art styles share one id" }).optional(),
  shell: z.array(shellStyleSchema).max(SHELL_MAX.held).refine(unique, { message: "two shells share one id" }).optional(),
  pickedHud: id.optional(),
  pickedArt: id.optional(),
  pickedShell: id.optional(),
});

export function parseHudStyle(input: unknown): Result<HudStyle> {
  return parseAt("HUD style", hudStyleSchema, input);
}
export function parseArtStyle(input: unknown): Result<ArtStyle> {
  return parseAt("art style", artStyleSchema, input);
}
export function parseShellStyle(input: unknown): Result<ShellStyle> {
  return parseAt("shell", shellStyleSchema, input);
}
export function parseGameLook(input: unknown): Result<GameLook> {
  return parseAt("game look", gameLookSchema, input);
}
