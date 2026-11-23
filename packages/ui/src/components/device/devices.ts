// THE TARGETS A PIECE OF WORK IS PREVIEWED ON (spark games S3, the console direction): a TV across the room on a pad, a
// phone held in portrait under a thumb, a desktop window under a mouse. Pure: each target's native size, the unit
// its type is judged in, its input, and where its viewer sits - the facts a spec plate (./Readout.tsx) reads off.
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

/** A size given in hundredths of a target's height (`axis` "h") or width ("w"), as a whole number in its unit. */
export function onDevice(d: DeviceSpec, hundredths: number, axis: "h" | "w" = "h"): number {
  return Math.round((hundredths * (axis === "w" ? d.w : d.h)) / 100);
}
