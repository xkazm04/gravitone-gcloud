// A HUD'S CONTROLS AS DATA (spark games S3, the console desk), pure: every parameter of a HudStyle the channel editor
// draws as a control and the compare sheet as a row - its group, its label, how to read it and how to set it. The
// colours are their own list: a colour is read and set as a swatch, not stepped.
import { HUD_CHOICE_LAYOUTS, HUD_CHOICE_SHAPES, HUD_FONT_FACTS, HUD_FONTS, HUD_PANEL_POSITIONS, HUD_PANEL_SHAPES, type HudColors, type HudFontId, type HudStyle } from "@gt/domain/gameLook";

export type ParamGroup = "type" | "scale" | "panel" | "choices";

type Base = { readonly id: string; readonly group: ParamGroup; readonly label: string };

export type StepParam = Base & {
  readonly kind: "step";
  readonly options: readonly string[];
  readonly get: (h: HudStyle) => string;
  readonly set: (h: HudStyle, v: string) => HudStyle;
  /** The value as the owner reads it (a face's family name). */
  readonly show: (v: string) => string;
  /** A face: the value is drawn in it. */
  readonly face?: true;
};

export type RangeParam = Base & {
  readonly kind: "range";
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly get: (h: HudStyle) => number;
  readonly set: (h: HudStyle, v: number) => HudStyle;
  readonly show: (v: number) => string;
};

export type Param = StepParam | RangeParam;

const fontName = (v: string): string => HUD_FONT_FACTS[v as HudFontId]?.name ?? v;
const asIs = (v: string): string => v;
const tenth = (v: number): string => v.toFixed(1);
const share = (v: number): string => `${Math.round(v * 100)}%`;
const round = (v: number, step: number): number => Math.round(v / step) * step;

export const PARAMS: readonly Param[] = [
  { id: "display", group: "type", label: "names", kind: "step", options: HUD_FONTS, face: true, show: fontName, get: (h) => h.fonts.display, set: (h, v) => ({ ...h, fonts: { ...h.fonts, display: v as HudFontId } }) },
  { id: "text", group: "type", label: "lines", kind: "step", options: HUD_FONTS, face: true, show: fontName, get: (h) => h.fonts.text, set: (h, v) => ({ ...h, fonts: { ...h.fonts, text: v as HudFontId } }) },
  { id: "subtitle", group: "scale", label: "subtitle", kind: "range", min: 2, max: 5, step: 0.1, show: tenth, get: (h) => h.scale.subtitle, set: (h, v) => ({ ...h, scale: { ...h.scale, subtitle: round(v, 0.1) } }) },
  { id: "speaker", group: "scale", label: "speaker", kind: "range", min: 1.4, max: 4, step: 0.1, show: tenth, get: (h) => h.scale.speaker, set: (h, v) => ({ ...h, scale: { ...h.scale, speaker: round(v, 0.1) } }) },
  { id: "choice", group: "scale", label: "choice", kind: "range", min: 2, max: 4.6, step: 0.1, show: tenth, get: (h) => h.scale.choice, set: (h, v) => ({ ...h, scale: { ...h.scale, choice: round(v, 0.1) } }) },
  { id: "shape", group: "panel", label: "shape", kind: "step", options: HUD_PANEL_SHAPES, show: asIs, get: (h) => h.panel.shape, set: (h, v) => ({ ...h, panel: { ...h.panel, shape: v as HudStyle["panel"]["shape"] } }) },
  { id: "position", group: "panel", label: "at", kind: "step", options: HUD_PANEL_POSITIONS, show: asIs, get: (h) => h.panel.position, set: (h, v) => ({ ...h, panel: { ...h.panel, position: v as HudStyle["panel"]["position"] } }) },
  { id: "width", group: "panel", label: "width", kind: "range", min: 0.3, max: 1, step: 0.02, show: share, get: (h) => h.panel.width, set: (h, v) => ({ ...h, panel: { ...h.panel, width: round(v, 0.02) } }) },
  { id: "cshape", group: "choices", label: "shape", kind: "step", options: HUD_CHOICE_SHAPES, show: asIs, get: (h) => h.choices.shape, set: (h, v) => ({ ...h, choices: { ...h.choices, shape: v as HudStyle["choices"]["shape"] } }) },
  { id: "layout", group: "choices", label: "layout", kind: "step", options: HUD_CHOICE_LAYOUTS, show: asIs, get: (h) => h.choices.layout, set: (h, v) => ({ ...h, choices: { ...h.choices, layout: v as HudStyle["choices"]["layout"] } }) },
];

export const GROUPS: readonly ParamGroup[] = ["type", "scale", "panel", "choices"];

export const COLORS: readonly { readonly key: keyof HudColors; readonly label: string }[] = [
  { key: "subtitle", label: "subtitle" },
  { key: "speaker", label: "speaker" },
  { key: "panel", label: "panel" },
  { key: "choice", label: "choice" },
  { key: "choiceText", label: "choice text" },
  { key: "accent", label: "accent" },
];

/** A param's value as text, for a comparison. */
export const shown = (p: Param, h: HudStyle): string => (p.kind === "step" ? p.show(p.get(h)) : p.show(p.get(h)));

/** The params and colours a tweak moved off the proposal. */
export function moved(base: HudStyle, now: HudStyle): ReadonlySet<string> {
  const out = new Set<string>();
  for (const p of PARAMS) if (p.get(base) !== p.get(now)) out.add(p.id);
  for (const c of COLORS) if (base.colors[c.key] !== now.colors[c.key]) out.add(`color:${c.key}`);
  return out;
}

/** A proposal as the desk draws it: tweaked this visit, else as proposed. */
export const styleOf = (tweaks: Readonly<Record<string, HudStyle>>, h: HudStyle): HudStyle => tweaks[h.id] ?? h;
