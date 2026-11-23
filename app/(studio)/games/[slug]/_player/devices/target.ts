// A HUD ON A TARGET (spark games S3, the console direction), pure: what a HudStyle's type sizes come to on a TV, a phone
// or a desktop window, what a portrait phone cannot keep of a HUD laid out for landscape, and the pad's buttons in the
// order choices 1-9 take them. The targets themselves are @gt/ui's (device/devices.ts); the sizes are the frame's
// own (../../_look/hud.ts): hundredths of the height on a landscape target, of the width on a portrait one.
import { DEVICES, onDevice, type DeviceId } from "@gt/ui/components/device/devices.ts";

import type { HudStyle } from "@gt/domain/gameLook";

import { HUD_DEFAULT_SCALE, HUD_PORTRAIT_K, type HudForm } from "../../_look/hud.ts";

/** The pad's face and shoulder buttons, in the order choices 1-9 take them. */
export const PAD = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "☰"] as const;

export const formOf = (device: DeviceId): HudForm => (device === "phone" ? "portrait" : "landscape");

export type TypeSizes = { readonly subtitle: number; readonly speaker: number; readonly choice: number };

/** What a HUD's type sizes come to on a target, rounded to its unit. */
export function typeOn(device: DeviceId, hud: HudStyle | undefined): TypeSizes {
  const d = DEVICES[device];
  const s = hud?.scale ?? HUD_DEFAULT_SCALE;
  const at = (v: number): number => (formOf(device) === "portrait" ? onDevice(d, v * HUD_PORTRAIT_K, "w") : onDevice(d, v));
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

/** The spec plate's stamps and notes for a HUD on a target (@gt/ui Readout). */
export function readoutOf(device: DeviceId, hud: HudStyle | undefined): { readonly stamps: readonly { readonly value: string; readonly label: string }[]; readonly notes: readonly string[] } {
  const t = typeOn(device, hud);
  const u = DEVICES[device].unit;
  return {
    stamps: [
      { value: `${t.subtitle} ${u}`, label: "subtitle" },
      { value: `${t.speaker} ${u}`, label: "speaker" },
      { value: `${t.choice} ${u}`, label: "choice" },
    ],
    notes: device === "phone" ? reflowOf(hud) : [],
  };
}
