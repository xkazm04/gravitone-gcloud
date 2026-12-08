"use client";

// THE TARGET THE ROOM PREVIEWS ON (spark games S3, the console direction): the device and whether its limits are drawn,
// held by the room (../../_room/Room.tsx) so the player and the Look department's monitor open on the same hardware,
// and remembered across visits under the shell's registered key (_shell/keys.ts) - a convenience, not data.
import { DEVICE_IDS, type DeviceId } from "@gt/ui/components/device/devices.ts";

import { useStored } from "@gt/ui/storage/useStored";

import { GAMES_TARGET } from "../../../../_shell/keys.ts";
import { useShell } from "../../../../_shell/Providers.tsx";

export type Target = {
  readonly device: DeviceId;
  readonly safe: boolean;
  readonly setDevice: (d: DeviceId) => void;
  readonly setSafe: (on: boolean) => void;
};

const LIMITS = " limits";

export function useTarget(): Target {
  const { store } = useShell();
  const [stored, setStored] = useStored(store, GAMES_TARGET, "tv");
  const safe = stored.endsWith(LIMITS);
  // The key holds any string (_shell/keys.ts): an id this build does not know opens on the TV.
  const device = DEVICE_IDS.find((d) => d === stored.replace(LIMITS, "")) ?? "tv";
  const keep = (d: DeviceId, on: boolean): void => void setStored(on ? d + LIMITS : d);
  return { device, safe, setDevice: (d) => keep(d, safe), setSafe: (on) => keep(device, on) };
}
