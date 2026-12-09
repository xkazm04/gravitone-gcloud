"use client";

// THE TARGET THE ROOM PREVIEWS ON (spark games S3, the console direction): the device and whether its limits are drawn,
// held by the room (../../_room/Room.tsx) so the player and the Look department's monitor open on the same hardware,
// and remembered across visits - a convenience, not data. Kept beside the room's scale (Room.tsx `gt.games.room.z`):
// plain localStorage, profile-wide and cleared wholesale with the account (lib/identityEviction.ts). Not a shell key: the
// shell's registered keys ship on every studio route, and /audio has no bytes to spare (pipeline/bundle-budget.json).
import { useEffect, useState } from "react";

import { DEVICE_IDS, type DeviceId } from "@gt/ui/components/device/devices.ts";

export type Target = {
  readonly device: DeviceId;
  readonly safe: boolean;
  readonly setDevice: (d: DeviceId) => void;
  readonly setSafe: (on: boolean) => void;
};

export const TARGET_KEY = "gt.games.target";
const LIMITS = " limits";

export function useTarget(): Target {
  const [stored, setStored] = useState("tv");
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(TARGET_KEY);
      if (v !== null && v !== "") queueMicrotask(() => setStored(v));
    } catch {
      // drop: storage off, the TV
    }
  }, []);
  const safe = stored.endsWith(LIMITS);
  // Any string may be held: an id this build does not know opens on the TV.
  const device = DEVICE_IDS.find((d) => d === stored.replace(LIMITS, "")) ?? "tv";
  const keep = (d: DeviceId, on: boolean): void => {
    const v = on ? d + LIMITS : d;
    setStored(v);
    try {
      window.localStorage.setItem(TARGET_KEY, v);
    } catch {
      // drop: storage off, the target lasts this visit
    }
  };
  return { device, safe, setDevice: (d) => keep(d, safe), setSafe: (on) => keep(device, on) };
}
