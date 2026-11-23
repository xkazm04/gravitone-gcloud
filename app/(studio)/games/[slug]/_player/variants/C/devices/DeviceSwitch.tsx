"use client";

// THE TARGET SELECTOR (console direction): TV, phone, desktop as one segmented control, and the target's limits as a
// toggle beside it (a desktop window has none to draw, so the toggle leaves with it).
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import { DEVICE_IDS, DEVICES, type DeviceId } from "./devices.ts";
import s from "./readout.module.css";

const OPTIONS = DEVICE_IDS.map((id) => ({ value: id, label: DEVICES[id].name }));

export function DeviceSwitch({ device, onDevice, safe, onSafe }: { readonly device: DeviceId; readonly onDevice: (d: DeviceId) => void; readonly safe: boolean; readonly onSafe: (on: boolean) => void }) {
  return (
    <span className={s.switch}>
      <Seg label="Target" options={OPTIONS} value={device} onChange={onDevice} />
      {device !== "desktop" && <Toggle label={device === "tv" ? "safe area" : "reach"} on={safe} onToggle={onSafe} />}
    </span>
  );
}
