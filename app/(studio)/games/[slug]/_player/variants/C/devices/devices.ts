// THE TARGETS A GAME SHIPS TO (console direction, spark games S3 /prototype C): a TV across the room on a pad, a phone
// held in portrait under a thumb, a desktop window under a mouse. Pure: each target's native size, its input, where the
// player sits, and what a HudStyle's type sizes come to there - the numbers the owner judges a HUD by.
//
// Sizes: a HudStyle's scale is hundredths of the frame's height (gameLook HudScale). On a landscape target that is
// read straight off its native height. A phone in portrait re-flows the HUD under the picture, so its type follows
// the screen's WIDTH instead: PHONE_K hundredths of the width per scale unit (3.4 -> ~16 pt on a 390 pt phone, the
// size a phone body face sits at). The same constant is in ./phone.module.css; keep the two equal.
import type { HudStyle } from "@gt/domain/gameLook";

export const DEVICE_IDS = ["tv", "phone", "desktop"] as const;
export type DeviceId = (typeof DEVICE_IDS)[number];

export type DeviceSpec = {
  readonly id: DeviceId;
  readonly name: string;
  readonly w: number;
  readonly h: number;
  /** px on a TV and a desktop, pt on a phone. */
  readonly unit: "px" | "pt";
  readonly input: string;
  readonly seat: string;
};

export const DEVICES: Readonly<Record<DeviceId, DeviceSpec>> = {
  tv: { id: "tv", name: "TV", w: 1920, h: 1080, unit: "px", input: "pad", seat: "3 m" },
  phone: { id: "phone", name: "Phone", w: 390, h: 844, unit: "pt", input: "touch", seat: "30 cm" },
  desktop: { id: "desktop", name: "Desktop", w: 1280, h: 720, unit: "px", input: "mouse · keys", seat: "60 cm" },
};

export const PHONE_K = 1.2;

/** The pad's face and shoulder buttons, in the order choices 1-9 take them. */
export const PAD = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "☰"] as const;

export type TypeSizes = { readonly subtitle: number; readonly speaker: number; readonly choice: number };

/** The studio frame's own sizes (../../../_look/hud.module.css defaults), for a frame with no HUD proposed. */
const STUDIO_SCALE: TypeSizes = { subtitle: 3.2, speaker: 2.2, choice: 2.8 };

/** What a HUD's type sizes come to on a target, rounded to its unit. */
export function typeOn(d: DeviceSpec, hud: HudStyle | undefined): TypeSizes {
  const s = hud?.scale ?? STUDIO_SCALE;
  const at = (v: number): number => Math.round(d.id === "phone" ? (v * PHONE_K * d.w) / 100 : (v * d.h) / 100);
  return { subtitle: at(s.subtitle), speaker: at(s.speaker), choice: at(s.choice) };
}

/** What a portrait phone cannot keep of a HUD laid out for landscape: each a "was → is" pair. */
export function reflowOf(hud: HudStyle | undefined): readonly string[] {
  if (hud === undefined) return [];
  const out: string[] = [];
  if (hud.panel.position !== "bottom") out.push(`panel ${hud.panel.position} → under the picture`);
  if (hud.choices.layout !== "stack") out.push(`choices ${hud.choices.layout} → stack`);
  return out;
}
