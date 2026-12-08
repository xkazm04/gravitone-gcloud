"use client";

// THE TARGET THE ROOM PREVIEWS ON (spark games S3, the console direction): the device and whether its limits are drawn,
// held by the room (../../_room/Room.tsx) so the player and the Look department's monitor open on the same hardware,
// and remembered across visits under the shell's registered keys (_shell/keys.ts) - a convenience, not data.
import type { DeviceId } from "@gt/ui/components/device/devices.ts";

import { useStored } from "@gt/ui/storage/useStored";

import { GAMES_LIMITS, GAMES_TARGET } from "../../../../_shell/keys.ts";
import { useShell } from "../../../../_shell/Providers.tsx";

export type Target = {
  readonly device: DeviceId;
  readonly safe: boolean;
  readonly setDevice: (d: DeviceId) => void;
  readonly setSafe: (on: boolean) => void;
};

export function useTarget(): Target {
  const { store } = useShell();
  const [device, setDevice] = useStored(store, GAMES_TARGET, "tv");
  const [safe, setSafe] = useStored(store, GAMES_LIMITS, "off");
  return { device, safe: safe === "on", setDevice: (d) => void setDevice(d), setSafe: (on) => void setSafe(on ? "on" : "off") };
}
