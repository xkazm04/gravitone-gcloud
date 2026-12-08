import { createHash } from "node:crypto";

import { err, ok, type Result } from "@gt/domain/errors";
import { GAME_MAX, NARRATOR, type Game, type Location, type Role, type Screen } from "@gt/domain/game";
import { OWN_ART } from "@gt/domain/gameLook";
import type { Pose } from "@gt/domain/gameStaging";

import type { ArtScope } from "./jobs.ts";

// WHAT A GAME'S PICTURES ARE DRAWN FROM (spark games WP3) - the work an art ask names and the words of every draw. Pure.
//
// The method is the production's, as measured (lib/production/draw.ts, spark character-cores WP4: wardrobe held 18/18):
// image 1 is the place's empty plate, images 2-3 the invariant sheets of the screen's two FOREGROUND roles (Codex takes
// three references, so a third role on screen is written, never shown), and the guard sentence that keeps who a person is
// apart from what they wear. Every role on screen has its FULL card restated on every call (registry
// identity-split-from-state: the identity block travels with the draw, never assumed from an earlier one).
//
// A sheet is identity only (registry reference-shows-only-invariants): one neutral sheet, plain ground, no scene. It is
// drawn in the game's look so the screens that carry it are not asked to translate a medium as well as a face.

/** A screen's variant ids, in draw order; each takes its own camera so the three are three choices, not one thrice. */
export const VARIANT_IDS = ["v1", "v2", "v3"] as const;
const CAMERA: Readonly<Record<string, string>> = { v1: "A wide shot.", v2: "A medium shot.", v3: "A close shot on the foreground." };

/** A variant's stored prompt is at most this long (the door's `prompt` budget). */
const PROMPT_MAX = 4000;

const noStop = (s: string): string => s.trim().replace(/[.\s]+$/, "");

/** The picked concept's look: the medium, palette, era and lens the game was conceived in. */
export function lookOf(g: Game): string | undefined {
  return g.concepts.find((c) => c.picked === true)?.look;
}

/** The look a new draw is made in (S3 WP-L4): the owner's picked art style - its words, id and name - else the picked
 *  concept's words. A pick changes what is drawn next, never what is drawn: no picture is redrawn for it. */
export type DrawLook = { readonly words: string; readonly artId?: string; readonly name?: string };

export function drawLookOf(g: Game): DrawLook | undefined {
  const picked = g.look?.pickedArt === undefined ? undefined : g.look.art?.find((a) => a.id === g.look?.pickedArt);
  if (picked !== undefined) return { words: picked.look, artId: picked.id, name: picked.name };
  const words = lookOf(g);
  return words === undefined ? undefined : { words };
}

/** Whether a draw in this look restyles its references: a picked art style other than the game's own may meet a plate
 *  or a sheet drawn in another look, so the look goes first and the references give their place and people only. */
export const restyles = (l: DrawLook | undefined): boolean => l?.artId !== undefined && l.artId !== OWN_ART;

/** The roles on a screen that exist in the game, in its order (the narrator is no one on screen). */
export const onScreen = (g: Game, s: Screen): readonly Role[] => s.roleIds.filter((r) => r !== NARRATOR).flatMap((r) => g.roles.filter((x) => x.id === r));

/** The two foreground roles: the ones whose sheets the draw carries. */
export const foreground = (g: Game, s: Screen): readonly Role[] => onScreen(g, s).slice(0, 2);

export function sheetPrompt(r: Role, look: string): string {
  return `${r.name}: ${noStop(r.card)}. Character reference sheet of this one person on one plain mid-grey ground: full-body front, three-quarter and side views, and a head close-up at rest; neutral expression, even soft light, no props, no labels, no text. Drawn in this look: ${noStop(look)}.`;
}

export function platePrompt(l: Location, look: string): string {
  return `${l.name}: ${noStop(l.card)}. An empty establishing view of this place: no people, no figures, no animals, no text. The look: ${noStop(look)}.`;
}

const ROOM = "Keep the place of image 1: its architecture, its furniture, its light and its palette; the camera may move within it.";
const WHO = "Take only who each person is from their reference sheet (face, hair, build); their clothes are the ones written above, not the clothes in the sheets.";
// A style sample (S3 WP-L3): the references were drawn in the game's own look, so the place and the people are taken
// from them and the medium is not - the look block goes FIRST and the guards say what not to copy (registry
// image-prompt-composition: style-first-token-ordering, two-block-style-and-action).
const ROOM_RESTYLED = "Keep the place of image 1: its architecture, its layout and its furniture, redrawn in the look written first, not in the medium or palette of image 1.";
const WHO_RESTYLED = `${WHO} Draw them in the look written first, not in the medium of the sheets.`;

/** The roles' images, as the prompt names them: image 2 is the first foreground role's sheet, image 3 the second's. */
function imagesLine(loc: Location, fg: readonly Role[]): string {
  const sheets = fg.map((r, i) => `Image ${i + 2} is a reference sheet of ${r.name}.`).join(" ");
  return `Image 1 is ${loc.name}.${sheets === "" ? "" : ` ${sheets}`}`;
}

/** One variant's prompt: the references, every role's full card, the moment, the look, the guards. `restyle`: a style
 *  sample's draw (S3 WP-L3) - the look first, and the references' place and people kept without their medium. */
export function screenPrompt(g: Game, s: Screen, variantId: string, look: string, o: { readonly restyle?: boolean } = {}): Result<string> {
  const loc = g.locations.find((l) => l.id === s.locationId);
  if (loc === undefined) return err("refused", `${s.id} is set in ${s.locationId}, which the game does not have`);
  const roles = onScreen(g, s);
  const fg = roles.slice(0, 2);
  // Every role's full card; past the stored prompt's budget the roles WITHOUT a sheet fall back to their names (the
  // foreground's cards are never cut: they are what the sheets are checked against).
  const full = roles.map((r) => `${r.name}: ${noStop(r.card)}.`).join(" ");
  const cards = full.length + 2400 <= PROMPT_MAX ? full : fg.map((r) => `${r.name}: ${noStop(r.card)}.`).join(" ");
  const behind = roles.length > 2 ? ` ${roles.slice(2).map((r) => r.name).join(" and ")} ${roles.length === 3 ? "is" : "are"} in the scene without a sheet; draw them from their words alone.` : "";
  const count = roles.length === 0 ? "No people in the frame." : `Exactly ${roles.length} ${roles.length === 1 ? "person" : "people"} in the frame.`;
  const lookLine = `The look: ${noStop(look)}.`;
  const tail = [behind.trim(), count, "No text, no captions."];
  const parts =
    o.restyle === true
      ? [lookLine, imagesLine(loc, fg), cards, `The moment: ${noStop(s.happens)}.`, CAMERA[variantId] ?? "", ROOM_RESTYLED, fg.length === 0 ? "" : WHO_RESTYLED, ...tail]
      : [imagesLine(loc, fg), cards, `The moment: ${noStop(s.happens)}.`, CAMERA[variantId] ?? "", lookLine, ROOM, fg.length === 0 ? "" : WHO, ...tail];
  return ok(parts.filter((p) => p !== "").join(" "));
}

/** A style sample's prompt (S3 WP-L3): the screen's wide variant drawn in a proposed art style's look words. */
export const samplePrompt = (g: Game, s: Screen, look: string): Result<string> => screenPrompt(g, s, "v1", look, { restyle: true });

/** A style sample of a game with no screen yet (S3 WP-L4, the new game's Look step): the picked concept drawn as one
 *  wide establishing moment in the style's words - the look first, the premise as the moment, the concept's roles by
 *  their cards (at most two in the frame), no references: nothing is drawn yet to carry. */
export function conceptSamplePrompt(g: Game, look: string): Result<string> {
  const c = g.concepts.find((x) => x.picked === true);
  if (c === undefined) return err("refused", `${g.slug} has no picked concept to draw a sample of`);
  const roles = c.roles.slice(0, 2);
  const cards = roles.map((r) => `${r.name}: ${noStop(r.card)}.`).join(" ");
  const count = roles.length === 0 ? "No people in the frame." : `Exactly ${roles.length} ${roles.length === 1 ? "person" : "people"} in the frame.`;
  return ok([`The look: ${noStop(look)}.`, `${noStop(c.title)}: ${noStop(c.premise)}.`, cards, "One wide establishing moment of this story, the place and its light first.", count, "No text, no captions."].filter((p) => p !== "").join(" ").slice(0, PROMPT_MAX));
}

/** The references a variant is drawn against, as game.json records them. */
export const refsOf = (g: Game, s: Screen): readonly string[] => [`plate:${s.locationId}`, ...foreground(g, s).map((r) => `sheet:${r.id}`)];

/* ── Portraits (spark game-engine WP-D) ───────────────────────────────────── */
//
// A framed head and shoulders on its own ground, shown beside the role's lines: one draw per pose, against the role's
// sheet alone. The sheet is a face at rest, and a reference carries its state as strongly as its identity (registry
// reference-shows-only-invariants), so the pose is written as what face, gaze and shoulders do and the guard says the
// resting face is not copied. A neutral portrait is never the reference of the others, for the same reason. The framing
// words are one constant: a player sees the poses replace each other in one place. The margin survives a round crop.

/** The poses an ask draws when it names none. */
export const DEFAULT_POSES: readonly Pose[] = ["neutral", "glad", "angry", "afraid"];

const POSE_WORDS: Readonly<Record<Pose, string>> = {
  neutral: "at rest and attentive, the mouth closed, the gaze level, the shoulders easy",
  glad: "glad, a real smile that reaches the eyes, the head lifted, the shoulders open",
  angry: "angry, the brow drawn down, the jaw set, a hard direct stare, the head pushed forward",
  afraid: "afraid, the eyes wide and fixed on something past the viewer, the mouth a little open, the shoulders drawn up and back",
  sad: "sad, the eyes lowered, the mouth slack at its corners, the head bowed, the shoulders sunk",
  surprised: "surprised, the brows raised, the eyes wide, the mouth open, the head drawn back",
  sly: "sly, a one-sided half smile, the eyes narrowed and looking sideways, the head tilted",
  tired: "tired, the eyelids heavy, the face drawn, the head leaning, the shoulders slack",
};

const FRAMING = "A head-and-shoulders portrait, the head turned slightly three-quarter and centred, the whole head inside the frame with clear space on every side. Behind it one plain, softly shaded ground in a muted colour of the look, edge to edge; no scene, no border.";
const PORTRAIT_WHO = "Image 1 shows who this is: keep the face, hair, build, colouring and clothes exactly, so that it is plainly the same one. Do not copy the sheet's resting expression, its grey ground or its several views.";

/** One pose's prompt: the role's full card, the framing, the state, the look, the guards. `restyle`: the look goes first
 *  and the sheet gives the person without its medium, as a screen's does. */
export function portraitPrompt(r: Role, pose: Pose, look: string, o: { readonly restyle?: boolean } = {}): string {
  const lookLine = `The look: ${noStop(look)}.`;
  const who = [`Image 1 is a reference sheet of ${r.name}.`, `${r.name}: ${noStop(r.card)}.`];
  const state = `The expression: ${POSE_WORDS[pose]}; readable at a small size.`;
  const tail = [`Only ${r.name} in the frame, once.`, "No text, no captions."];
  const parts =
    o.restyle === true
      ? [lookLine, ...who, FRAMING, state, PORTRAIT_WHO, "Draw it in the look written first, not in the medium of the sheet.", ...tail]
      : [...who, FRAMING, state, lookLine, PORTRAIT_WHO, ...tail];
  return parts.join(" ");
}

/** One portrait to draw. `was`: the blob the pose held at the ask, so a job run again knows its own landing. */
export type PortraitRef = { readonly roleId: string; readonly pose: Pose; readonly was?: string };

/** The portraits a scope names. A role AND a pose both named are drawn whether held or not (that is the redraw); else
 *  only what is missing, a DRY stand-in counting as missing, over the named roles or every role that speaks. */
function portraitsAsked(g: Game, scope: Extract<ArtScope, { kind: "portraits" }>): Result<readonly PortraitRef[]> {
  for (const id of scope.roleIds ?? []) if (!g.roles.some((r) => r.id === id)) return err("not-found", `${g.slug} has no role ${id}`);
  const speaks = new Set(g.screens.flatMap((s) => s.lines.map((l) => l.roleId)));
  const roles = g.roles.filter((r) => (scope.roleIds === undefined ? speaks.has(r.id) : scope.roleIds.includes(r.id)));
  const again = scope.roleIds !== undefined && scope.poses !== undefined;
  const out: PortraitRef[] = [];
  for (const r of roles) {
    for (const pose of new Set(scope.poses ?? DEFAULT_POSES)) {
      const held = r.portraits?.find((p) => p.pose === pose);
      if (held !== undefined && held.dry !== true && !again) continue;
      out.push({ roleId: r.id, pose, ...(held === undefined ? {} : { was: held.blobSha }) });
    }
  }
  return ok(out);
}

export type PortraitChunk = { readonly sheets: readonly string[]; readonly portraits: readonly PortraitRef[] };

/** Portraits as at most `slots` jobs. A role's poses stay together and behind its own sheet, so no sheet is drawn twice;
 *  each role goes to the job with the fewest draws so far. */
export function portraitChunks(work: PortraitChunk, slots: number): readonly PortraitChunk[] {
  const roles = [...new Set(work.portraits.map((p) => p.roleId))];
  const jobs = Array.from({ length: Math.min(Math.max(1, slots), roles.length) }, () => ({ sheets: [] as string[], portraits: [] as PortraitRef[] }));
  for (const id of roles) {
    const least = jobs.reduce((a, b) => (b.sheets.length + b.portraits.length < a.sheets.length + a.portraits.length ? b : a));
    if (work.sheets.includes(id)) least.sheets.push(id);
    least.portraits.push(...work.portraits.filter((p) => p.roleId === id));
  }
  return jobs;
}

/* ── The work an ask names ────────────────────────────────────────────────── */

export type ArtWork = {
  /** The look every draw of the work is made in (WP-L4: the picked art style, else the concept's). */
  readonly look: DrawLook;
  readonly sheets: readonly string[];
  readonly plates: readonly string[];
  readonly variants: readonly { readonly screenId: string; readonly variantId: string }[];
  readonly portraits: readonly PortraitRef[];
  /** Screens the scope named that cannot be drawn, each with why. */
  readonly skipped: readonly string[];
  /** A digest of every prompt the work would draw: a card, a look or a moment changed since the receipt is another receipt. */
  readonly digest: string;
};

const missingVariants = (s: Screen): string[] => {
  const held = s.image?.variants ?? [];
  const room = GAME_MAX.variants - held.length;
  return room <= 0 ? [] : VARIANT_IDS.filter((v) => !held.some((x) => x.id === v)).slice(0, room);
};

/** The draws `scope` asks for, sheets and plates a screen needs included; refused when the game has no look yet. */
export function artWork(g: Game, scope: ArtScope): Result<ArtWork> {
  const drawLook = drawLookOf(g);
  if (drawLook === undefined) return err("refused", `${g.slug} has no picked concept, so no look to draw in`);
  const look = drawLook.words;
  const restyle = restyles(drawLook);
  const sheets = new Set<string>();
  const plates = new Set<string>();
  const variants: { screenId: string; variantId: string }[] = [];
  const portraits: PortraitRef[] = [];
  const skipped: string[] = [];
  const prompts: string[] = [`look:${look}`];
  const wantSheet = (r: Role): void => {
    if (r.sheetSha === undefined && !sheets.has(r.id)) {
      sheets.add(r.id);
      prompts.push(sheetPrompt(r, look));
    }
  };
  const wantPlate = (l: Location): void => {
    if (l.plateSha === undefined && !plates.has(l.id)) {
      plates.add(l.id);
      prompts.push(platePrompt(l, look));
    }
  };
  if (scope.kind === "cast") g.roles.forEach(wantSheet);
  else if (scope.kind === "locations") g.locations.forEach(wantPlate);
  else if (scope.kind === "portraits") {
    const asked = portraitsAsked(g, scope);
    if (!asked.ok) return asked;
    for (const p of asked.value) {
      const r = g.roles.find((x) => x.id === p.roleId);
      if (r === undefined) continue;
      wantSheet(r);
      portraits.push(p);
      // What the pose holds is in the digest: the redraw after a landing is another receipt.
      prompts.push(portraitPrompt(r, p.pose, look, { restyle }), `held:${p.was ?? "none"}`);
    }
  } else {
    const named = scope.screenIds;
    if (named !== undefined) for (const sid of named) if (!g.screens.some((s) => s.id === sid)) return err("not-found", `${g.slug} has no screen ${sid}`);
    const screens = named === undefined ? g.screens.filter((s) => s.image?.picked === undefined) : g.screens.filter((s) => named.includes(s.id));
    for (const s of screens) {
      const loc = g.locations.find((l) => l.id === s.locationId);
      if (loc === undefined) {
        skipped.push(`${s.id} is set in ${s.locationId}, which the game does not have`);
        continue;
      }
      const todo = missingVariants(s);
      if (todo.length === 0) continue;
      wantPlate(loc);
      foreground(g, s).forEach(wantSheet);
      for (const v of todo) {
        variants.push({ screenId: s.id, variantId: v });
        const p = screenPrompt(g, s, v, look, { restyle });
        prompts.push(p.ok ? p.value : p.error.message);
      }
    }
  }
  const digest = createHash("sha256").update(prompts.join("\u0000")).digest("hex").slice(0, 16);
  return ok({ look: drawLook, sheets: [...sheets], plates: [...plates], variants, portraits, skipped, digest });
}
