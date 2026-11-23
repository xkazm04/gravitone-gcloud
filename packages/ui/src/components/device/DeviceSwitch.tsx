// THE TARGET SELECTOR (spark games S3, the console direction): TV, phone, desktop as one Seg, and the target's limits
// as a Toggle beside it - a TV's safe areas, a phone's reach. A desktop window has no limits to draw, so the toggle
// leaves with it. Controlled: the caller holds the target and the limits.
import { Seg } from "../seg/Seg.tsx";
import { Toggle } from "../toggle/Toggle.tsx";
import { DEVICE_IDS, DEVICES, type DeviceId } from "./devices.ts";
import s from "./Device.module.css";

const OPTIONS = DEVICE_IDS.map((id) => ({ value: id, label: DEVICES[id].name }));

export type DeviceSwitchProps = {
  readonly device: DeviceId;
  readonly onDevice: (d: DeviceId) => void;
  readonly safe: boolean;
  readonly onSafe: (on: boolean) => void;
};

export function DeviceSwitch({ device, onDevice, safe, onSafe }: DeviceSwitchProps) {
  return (
    <span className={s.switch}>
      <Seg label="Target" options={OPTIONS} value={device} onChange={onDevice} />
      {device !== "desktop" && <Toggle label={device === "tv" ? "safe area" : "reach"} on={safe} onToggle={onSafe} />}
    </span>
  );
}
