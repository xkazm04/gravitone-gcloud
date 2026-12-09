import type { HudFontId, HudStyle } from "@gt/domain/gameLook";
import type { Prefs } from "@gt/domain/gameSave";

import { dressHud, dressSkin } from "./prefs.ts";

// A HUD STYLE AS THE SHELL'S COLOURS AND FACES (spark game-engine WP-B2), pure: the custom properties gameShell.ts SHELL_VARS
// promises on `.shell`. A HudStyle colours a subtitle panel and a choice; a shell also writes over bare pictures and on full
// pages, so pairs that read on each other are taken from the same six colours and nothing is added to them.

/** A face by id as a CSS font-family: whoever mounts the player has the files. */
export type Faces = (id: HudFontId) => string;
export type Form = "landscape" | "portrait";
export const DEVICES = ["tv", "desktop", "phone"] as const;
export type Device = (typeof DEVICES)[number];
export const formOf = (d: Device): Form => (d === "phone" ? "portrait" : "landscape");

const part = (c: string, at: number): number => parseInt(c.slice(at, at + 2), 16) / 255;
const alphaOf = (c: string): number => (c.length === 9 ? part(c, 7) : 1);
const opaque = (c: string): string => c.slice(0, 7);
const lin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (c: string): number => 0.2126 * lin(part(c, 1)) + 0.7152 * lin(part(c, 3)) + 0.0722 * lin(part(c, 5));
export function contrastOf(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** The first of `from` that reads on `ground`, else the one that reads best. */
const readable = (ground: string, from: readonly string[], least: number): string => from.find((c) => contrastOf(c, ground) >= least) ?? [...from].sort((a, b) => contrastOf(b, ground) - contrastOf(a, ground))[0] ?? ground;

/** What a game with no HUD proposed wears. */
const PLAIN = { light: "#f4f1ea", dark: "#101114", page: "#101114", pageText: "#f4f1ea", accent: "#e0b25a", plate: "#2a2c33", plateText: "#f4f1ea" } as const;
type Colours = { readonly [K in keyof typeof PLAIN]: string };

function coloursOf(h: HudStyle | undefined, contrast: Prefs["contrast"]): Colours {
  const high = contrast === "high";
  const least = high ? 7 : 4.5;
  if (h === undefined) return high ? { ...PLAIN, light: "#ffffff", dark: "#000000", page: "#000000", pageText: "#ffffff", plate: "#000000", plateText: "#ffffff" } : PLAIN;
  const c = h.colors;
  if (high) return { light: "#ffffff", dark: "#000000", page: "#000000", pageText: "#ffffff", accent: readable("#000000", [opaque(c.accent), opaque(c.speaker), "#ffffff"], least), plate: "#000000", plateText: "#ffffff" };
  const all = [c.subtitle, c.speaker, c.choice, c.choiceText, ...(alphaOf(c.panel) > 0 ? [c.panel] : [])].map(opaque);
  const byLight = [...all].sort((a, b) => luminance(b) - luminance(a));
  const light = byLight[0] ?? PLAIN.light;
  // A HUD whose panel is clear and whose choice is a veil still has a ground: the darkest colour it holds.
  const dark = byLight.at(-1) ?? PLAIN.dark;
  const paper = alphaOf(c.panel) >= 0.5;
  const page = paper ? opaque(c.panel) : dark;
  const plate = opaque(c.choice);
  return {
    light,
    dark,
    page,
    pageText: readable(page, [paper ? opaque(c.subtitle) : light, light, dark], least),
    accent: readable(dark, [opaque(c.accent), opaque(c.speaker), light], least),
    plate,
    plateText: readable(plate, [opaque(c.choiceText), light, dark], least),
  };
}

/** Every custom property of SHELL_VARS.shell but the two that count items. */
export function skinOf(h: HudStyle | undefined, faces: Faces, form: Form, prefs: Pick<Prefs, "contrast" | "textSize" | "plainFont" | "box">): Readonly<Record<string, string>> {
  const c = coloursOf(h, prefs.contrast);
  return dressSkin({
    "--u": `calc(${prefs.textSize} * ${form === "portrait" ? "1cqw" : "1cqh"})`,
    "--display": h === undefined ? "Georgia, serif" : faces(h.fonts.display),
    "--body": h === undefined ? "system-ui, sans-serif" : faces(h.fonts.text),
    "--light": c.light,
    "--dark": c.dark,
    "--page": c.page,
    "--page-text": c.pageText,
    "--accent": c.accent,
    "--plate": c.plate,
    "--plate-text": c.plateText,
  }, prefs);
}

/** The HUD as the preferences draw it: its type at the player's size, its panel opaque at high contrast. */
export function readableHud<H extends HudStyle>(h: H | undefined, p: Pick<Prefs, "textSize" | "contrast" | "plainFont" | "box">): H | undefined {
  return dressHud(readable0(h, p), p);
}
function readable0<H extends HudStyle>(h: H | undefined, p: Pick<Prefs, "textSize" | "contrast">): H | undefined {
  if (h === undefined) return undefined;
  const k = p.textSize;
  const scaled = { ...h, scale: { subtitle: h.scale.subtitle * k, speaker: h.scale.speaker * k, choice: h.scale.choice * k } };
  if (p.contrast === "normal") return scaled;
  const c = h.colors;
  const panel = alphaOf(c.panel) < 0.5 ? opaque(c.choice) : opaque(c.panel);
  const ink = [opaque(c.subtitle), "#ffffff", "#000000"];
  const plate = opaque(c.choice);
  return {
    ...scaled,
    colors: { ...c, panel, subtitle: readable(panel, ink, 7), speaker: readable(panel, [opaque(c.speaker), ...ink], 7), choice: plate, choiceText: readable(plate, [opaque(c.choiceText), "#ffffff", "#000000"], 7) },
    panel: { ...h.panel, shape: h.panel.shape === "none" ? "box" : h.panel.shape },
  };
}
