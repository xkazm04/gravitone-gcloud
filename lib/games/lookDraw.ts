import { createHash } from "node:crypto";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Game, Location, Role, Screen } from "@gt/domain/game";
import { HUD_ORNAMENT_SLOTS, type ArtStyle, type GameLook, type HudOrnamentSlot, type HudStyle } from "@gt/domain/gameLook";
import { holdsLook } from "@gt/domain/gameLookActs";

import { conceptSamplePrompt, drawLookOf, foreground, lookOf, platePrompt, samplePrompt, sheetPrompt, type DrawLook } from "./draw.ts";

// WHAT A GAME'S LOOK ASKS TO HAVE DRAWN (spark games S3 WP-L3), pure: the work of an art style's sample and of a HUD's
// three ornaments, and the words of every ornament draw. lib/games/jobs.ts prices it, the game-art producer
// (lib/producers/gameArt.ts) draws it on the Codex seat.
//
// A SAMPLE is one screen drawn in a proposed art style: the game-art variant draw with the style's look words in
// place of the game's (./draw.ts samplePrompt). The location's plate and the foreground roles' sheets are still
// carried; any the game lacks are drawn first in the game's own look, as a variant's would be. A sample is not a
// variant: it lands on the art style (sampleScreenId, sampleSha), never on the screen. A game with no screen yet (the new
// game's Look step, WP-L4) is sampled from its picked concept: one draw, no references, no sampleScreenId. Missing
// references are drawn in the look new draws take (./draw.ts drawLookOf: the picked art style, else the concept's).
//
// ORNAMENTS are a HUD's three drawn parts for 9-slice use - a corner piece, a frame edge, a button plate - in the
// HUD's colours and the picked art style's look (else the game's own). The prompt is the registry's
// image-prompt-composition: the style block first and in full (style-first-token-ordering), the colours each given a
// role (assigned-colour-roles), the part described as shapes and never by a noun that invites writing - the HUD's name
// and idea ("a harbour-master's ledger", "a placard") are left out for that reason (shape-language-over-nouns) - and
// the constraint block welded on last (no text, no figures). The ground is transparent, or one flat plain colour (the
// panel's, opaque) where the seat cannot give transparency, so the slices sit on the HUD's own panel.
//
// THE LOOK AN ASK READS is the game's own once it holds one, else the look the room showed (`seed`, its stand-ins):
// the request carries that seed, and the landing writes it down only if the game still holds none.

/** What a look ask names: a sample of one art style, or one HUD's ornaments. `seed`: the look as the room showed it,
 *  passed when the game holds none of its own. */
export type LookScope =
  | { readonly kind: "sample"; readonly artId: string; readonly screenId?: string; readonly seed?: GameLook }
  | { readonly kind: "ornaments"; readonly hudId: string; readonly seed?: GameLook };

export const isLookScope = (x: { readonly kind: string }): x is LookScope => x.kind === "sample" || x.kind === "ornaments";

/** The look an act reads: the game's own, else the seed the room showed. */
export const lookIn = (g: Game, seed: GameLook | undefined): GameLook => (holdsLook(g) ? (g.look ?? {}) : (seed ?? {}));

const noStop = (s: string): string => s.trim().replace(/[.\s]+$/, "");
const opaque = (hex: string): string => hex.slice(0, 7);

export const ORNAMENT_ASPECT: Readonly<Record<HudOrnamentSlot, "1:1" | "16:9">> = { corner: "1:1", frame: "1:1", buttonPlate: "16:9" };
export const ORNAMENT_WORDS: Readonly<Record<HudOrnamentSlot, string>> = { corner: "corner", frame: "frame", buttonPlate: "button plate" };

const SHAPE: Readonly<Record<HudOrnamentSlot, string>> = {
  corner: "ONE ornamental corner piece for the top-left corner of a panel: two short arms meeting at a right angle in the top-left of the square, a flourish where they meet, the rest of the square empty ground.",
  frame: "ONE rectangular border band filling the square edge to edge: a band of even width, no wider than a fifth of the side, running round all four sides with four matching corners; the band repeats evenly along each side so it can be cut into nine parts and stretched; the whole centre is one flat, empty field.",
  buttonPlate: "ONE wide, shallow plate filling the frame side to side with a small margin: a raised rim of even width round a flat, empty face; the rim repeats evenly so the plate can be cut into nine parts and stretched.",
};

/** The look a HUD's ornaments are drawn in: the picked art style's, else the game's own (its picked concept). */
export function ornamentLook(g: Game, l: GameLook): string | undefined {
  return (l.art ?? []).find((a) => a.id === l.pickedArt)?.look ?? lookOf(g);
}

/** One ornament's prompt: the look, the part as shapes, the ground, the colours by role, the constraints. */
export function ornamentPrompt(h: HudStyle, look: string, slot: HudOrnamentSlot): string {
  const c = h.colors;
  return [
    `The look: ${noStop(look)}.`,
    "A game interface ornament drawn in this look, flat and frontal, no perspective, no cast shadow.",
    SHAPE[slot],
    `On a transparent background; where transparency is not possible, on one flat, plain ground of ${opaque(c.panel)} with no texture, no gradient and no vignette.`,
    `Colours: the ornament's line and metal in ${opaque(c.accent)}, its fills in ${opaque(c.choice)}, its highlights in ${opaque(c.speaker)}; nothing else but their shading.`,
    "No text, no letters, no numbers, no symbols, no figures, no faces, no scene.",
  ].join(" ");
}

/** The work a look ask names, as the receipt prices it and the job's request carries it. */
export type LookWork = {
  readonly sheets: readonly string[];
  readonly plates: readonly string[];
  readonly units: number;
  /** The receipt's line: "1 sample in Woodcut broadside on the Codex seat". */
  readonly what: string;
  /** A digest of every prompt and of what the item holds now: a redraw after a landing is another receipt. */
  readonly digest: string;
  /** `screenId` absent: a game with no screen yet, sampled from its concept (WP-L4). */
  readonly sample?: { readonly artId: string; readonly screenId?: string; readonly name: string; readonly look: string; readonly seed?: GameLook };
  /** The look the references are drawn in when missing (WP-L4): the picked art style, absent for the game's own. */
  readonly look?: DrawLook;
  readonly ornaments?: { readonly hudId: string; readonly name: string; readonly prompts: Readonly<Record<HudOrnamentSlot, string>>; readonly seed?: GameLook };
};

const digestOf = (parts: readonly string[]): string => createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 16);
const plural = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;

/** The screen a sample is drawn of: the named one, else the start when it is pictured, else the first pictured, else the start. */
export function sampleScreenOf(g: Game, named: string | undefined): Screen | undefined {
  if (named !== undefined) return g.screens.find((s) => s.id === named);
  const pictured = (s: Screen | undefined): boolean => (s?.image?.variants.length ?? 0) > 0;
  const start = g.screens.find((s) => s.id === g.start);
  return pictured(start) ? start : (g.screens.find(pictured) ?? start ?? g.screens[0]);
}

/** A sample of a game with no screen yet (WP-L4): one draw of the picked concept in the style's words, nothing first. */
function conceptSampleWork(g: Game, art: ArtStyle, seed: { readonly seed?: GameLook }): Result<LookWork> {
  const prompt = conceptSamplePrompt(g, art.look);
  if (!prompt.ok) return prompt;
  return ok({ sheets: [], plates: [], units: 1, what: `1 sample in ${art.name} of the concept on the Codex seat`, digest: digestOf([prompt.value, `held:${art.sampleSha ?? "none"}`]), sample: { artId: art.id, name: art.name, look: art.look, ...seed } });
}

function sampleWork(g: Game, l: GameLook, scope: Extract<LookScope, { kind: "sample" }>): Result<LookWork> {
  const art: ArtStyle | undefined = (l.art ?? []).find((a) => a.id === scope.artId);
  if (art === undefined) return err("not-found", `${g.slug} has no art style ${scope.artId}`);
  const seed = holdsLook(g) || scope.seed === undefined ? {} : { seed: scope.seed };
  if (scope.screenId === undefined && g.screens.length === 0) return conceptSampleWork(g, art, seed);
  const s = sampleScreenOf(g, scope.screenId);
  if (s === undefined) return err("not-found", scope.screenId === undefined ? `${g.slug} has no screen to draw a sample of` : `${g.slug} has no screen ${scope.screenId}`);
  const loc: Location | undefined = g.locations.find((x) => x.id === s.locationId);
  if (loc === undefined) return err("refused", `${s.id} is set in ${s.locationId}, which the game does not have`);
  const prompt = samplePrompt(g, s, art.look);
  if (!prompt.ok) return prompt;
  // The references a sample is drawn against, in the game's own look when they are missing.
  const missing: Role[] = foreground(g, s).filter((r) => r.sheetSha === undefined);
  const refLook = drawLookOf(g);
  const own = refLook?.words;
  if ((missing.length > 0 || loc.plateSha === undefined) && own === undefined) return err("refused", `${g.slug} has no picked concept, so its references cannot be drawn for a sample`);
  const sheets = missing.map((r) => r.id);
  const plates = loc.plateSha === undefined ? [loc.id] : [];
  const prompts = [prompt.value, `held:${art.sampleSha ?? "none"}`, ...missing.map((r) => sheetPrompt(r, own ?? "")), ...(loc.plateSha === undefined ? [platePrompt(loc, own ?? "")] : [])];
  const extra = [plates.length === 0 ? "" : plural(plates.length, "location plate"), sheets.length === 0 ? "" : plural(sheets.length, "cast sheet")].filter((x) => x !== "");
  const what = `1 sample in ${art.name} on the Codex seat${extra.length === 0 ? "" : ` + ${extra.join(" + ")} drawn first in ${refLook?.name ?? "the game's own look"}`}`;
  return ok({ sheets, plates, units: 1 + sheets.length + plates.length, what, digest: digestOf(prompts), sample: { artId: art.id, screenId: s.id, name: art.name, look: art.look, ...seed }, ...(refLook?.artId === undefined ? {} : { look: refLook }) });
}

function ornamentsWork(g: Game, l: GameLook, scope: Extract<LookScope, { kind: "ornaments" }>): Result<LookWork> {
  const h = (l.hud ?? []).find((x) => x.id === scope.hudId);
  if (h === undefined) return err("not-found", `${g.slug} has no HUD style ${scope.hudId}`);
  const look = ornamentLook(g, l);
  if (look === undefined) return err("refused", `${g.slug} has no picked art style or concept, so no look to draw ornaments in`);
  const prompts = Object.fromEntries(HUD_ORNAMENT_SLOTS.map((slot) => [slot, ornamentPrompt(h, look, slot)])) as Record<HudOrnamentSlot, string>;
  const held = HUD_ORNAMENT_SLOTS.map((slot) => `held:${h.ornaments?.[slot]?.blobSha ?? "none"}`);
  const seed = holdsLook(g) || scope.seed === undefined ? {} : { seed: scope.seed };
  return ok({
    sheets: [],
    plates: [],
    units: HUD_ORNAMENT_SLOTS.length,
    what: `${HUD_ORNAMENT_SLOTS.length} ornaments for ${h.name} (${HUD_ORNAMENT_SLOTS.map((s) => ORNAMENT_WORDS[s]).join(", ")}) on the Codex seat`,
    digest: digestOf([...HUD_ORNAMENT_SLOTS.map((s) => prompts[s]), ...held]),
    ornaments: { hudId: h.id, name: h.name, prompts, ...seed },
  });
}

/** The draws a look ask names, over the look the game holds (else the room's seed). */
export function lookWork(g: Game, scope: LookScope): Result<LookWork> {
  const l = lookIn(g, scope.seed);
  return scope.kind === "sample" ? sampleWork(g, l, scope) : ornamentsWork(g, l, scope);
}
