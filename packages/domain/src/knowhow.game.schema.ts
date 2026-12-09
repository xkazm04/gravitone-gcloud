import { z } from "zod";

import { parseAt } from "./door.ts";
import type { Result } from "./errors.ts";
import { GAME_MAX } from "./game.ts";
import { LOOK_MAX } from "./gameLook.ts";
import { gameSchema, screenSchema } from "./game.schema.ts";
import { artStyleSchema, gameLookSchema, hudStyleSchema } from "./gameLook.schema.ts";
import { POSES, STAGING_MAX } from "./gameStaging.ts";
import type { KnowhowGame } from "./knowhow.ts";

// THE KNOW-HOW GAME'S DOOR (spark games WP4b). A `knowhow/games/<slug>.json` another device pushed is read through
// here before the import turns it into a store folder. The schema is the game door's own (./game.schema.ts) with
// every blob sha swapped for a MediaRef, built from its shapes so a budget the game door holds is held here too;
// the import then passes the rebuilt game through the game door itself. Kept out of ./knowhow.ts so that file stays
// types only (a client module imports it; classic zod costs ~93 KB gzip on a first load, ./door.ts).

const segment = "[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}";
/** `<root>/<relative>`, forward slashes, no empty, `.` or `..` segment, nothing absolute. */
const LOGICAL_RE = new RegExp(`^[a-z0-9][a-z0-9._-]{0,63}(?:/${segment})+$`);

export const mediaRefSchema = z.strictObject({
  kind: z.enum(["image", "video", "audio"]),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  at: z.string().max(400).regex(LOGICAL_RE),
});

const S = screenSchema.shape;
const takeK = S.lines.element.shape.takes.element.omit({ blobSha: true }).extend({ media: mediaRefSchema });
const lineK = S.lines.element.extend({ takes: z.array(takeK).max(20) });
const imageS = S.image.unwrap();
const variantK = imageS.shape.variants.element.omit({ blobSha: true }).extend({ media: mediaRefSchema });
const screenK = screenSchema.extend({
  lines: z.array(lineK).max(GAME_MAX.linesPerScreen),
  image: imageS.extend({ variants: z.array(variantK).max(GAME_MAX.variants) }).optional(),
});

const G = gameSchema.shape;
const portraitK = G.roles.element.shape.portraits.unwrap().element.omit({ blobSha: true }).extend({ media: mediaRefSchema });
const roleK = G.roles.element.omit({ sheetSha: true, portraits: true }).extend({ sheet: mediaRefSchema.optional(), portraits: z.array(portraitK).max(POSES.length).optional() });
const trackK = G.tracks.unwrap().element.omit({ blobSha: true }).extend({ media: mediaRefSchema });
const locationK = G.locations.element.omit({ plateSha: true }).extend({ plate: mediaRefSchema.optional() });
const proposalK = G.proposals.unwrap().element.extend({ options: z.array(z.array(screenK).min(1).max(12)).length(3) });

// The look: a HUD's ornaments and an art style's sample become MediaRefs; the lists' refinements (one id each, a tuned
// HUD's parent held) are the game door's, and the import's pass through that door holds them.
const ornamentK = hudStyleSchema.shape.ornaments.unwrap().shape.corner.unwrap().omit({ blobSha: true }).extend({ media: mediaRefSchema });
const hudK = hudStyleSchema.extend({ ornaments: z.strictObject({ corner: ornamentK.optional(), frame: ornamentK.optional(), buttonPlate: ornamentK.optional() }).optional() });
const artK = artStyleSchema.omit({ sampleSha: true }).extend({ sample: mediaRefSchema.optional() });
const lookK = gameLookSchema.extend({ hud: z.array(hudK).max(LOOK_MAX.hud).optional(), art: z.array(artK).max(LOOK_MAX.art).optional() });

export const knowhowGameSchema = gameSchema.omit({ roles: true, locations: true, screens: true, proposals: true, look: true, tracks: true, readOnly: true }).extend({
  v: z.literal(1),
  owner: z.string().regex(/^dev:[a-z0-9-]{1,64}$/),
  ownerName: z.string().min(1).max(80).optional(),
  at: z.string().min(10).max(40),
  roles: z.array(roleK).max(24),
  locations: z.array(locationK).max(64),
  screens: z.array(screenK).max(GAME_MAX.screens),
  proposals: z.array(proposalK).max(200).optional(),
  look: lookK.optional(),
  tracks: z.array(trackK).max(STAGING_MAX.tracks).optional(),
});

export function parseKnowhowGame(input: unknown): Result<KnowhowGame> {
  return parseAt("knowhow game", knowhowGameSchema, input);
}
