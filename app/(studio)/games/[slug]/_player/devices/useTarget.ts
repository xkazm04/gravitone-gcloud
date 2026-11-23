"use client";

// THE TARGET THE ROOM PREVIEWS ON (spark games S3, the console direction): the device and whether its limits are drawn,
// held by the room (../../_room/Room.tsx) so the player and the Look department's monitor open on the same hardware,
// and remembered across visits in the one remembered-choice record (lib/useRemembered.ts) - a convenience, not data.
import { DEVICE_IDS, type DeviceId } from "@gt/ui/components/device/devices.ts";

import { useRemembered } from "@/lib/useRemembered";

export type Target = {
  readonly device: DeviceId;
  readonly safe: boolean;
  readonly setDevice: (d: DeviceId) => void;
  readonly setSafe: (on: boolean) => void;
};

const SAFE = ["on", "off"] as const;

export function useTarget(): Target {
  const [device, setDevice] = useRemembered<DeviceId>("games.target", "tv", DEVICE_IDS);
  const [safe, setSafe] = useRemembered<(typeof SAFE)[number]>("games.target.limits", "off", SAFE);
  return { device, safe: safe === "on", setDevice, setSafe: (on) => setSafe(on ? "on" : "off") };
}
