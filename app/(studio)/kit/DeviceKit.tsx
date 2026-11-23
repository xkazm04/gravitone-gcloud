"use client";

// THE CONSOLE'S CONTROLS AND HARDWARE (spark games S3, extracted from the console direction's player and Look desk):
// the Stepper and the Swatch, drawn beside Seg in the controls group, and the device preview - the shell around a
// screen on each target, the target switch with its limits, and the spec plate - in the production group. Each
// specimen holds its own state and does what it shows.
import { useState } from "react";

import { DeviceShell } from "@gt/ui/components/device/DeviceShell.tsx";
import { DEVICES, type DeviceId } from "@gt/ui/components/device/devices.ts";
import { DeviceSwitch } from "@gt/ui/components/device/DeviceSwitch.tsx";
import { Readout } from "@gt/ui/components/device/Readout.tsx";
import { Stepper } from "@gt/ui/components/seg/Stepper.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";
import { Swatch } from "@gt/ui/components/swatch/Swatch.tsx";

import { Row, Section, Spec } from "./Spec.tsx";
import k from "./kit.module.css";

const FACES = ["Cormorant Garamond", "Libre Baskerville", "Space Grotesk", "Cinzel"] as const;
const SCREENS = [
  { id: "s-1", title: "The Lease-Hour Bell" },
  { id: "s-2", title: "Ferrule's Delivery" },
  { id: "s-205", title: "The Clerk's Window" },
] as const;

export function StepperSwatchSpecs() {
  const [face, setFace] = useState(0);
  const [at, setAt] = useState(0);
  const [colors, setColors] = useState({ subtitle: "#f4e9d0", panel: "#0d0f0ccc" });
  const turnFace = (by: number): void => setFace((f) => (f + by + FACES.length) % FACES.length);
  const turnAt = (by: number): void => setAt((a) => (a + by + SCREENS.length) % SCREENS.length);
  const screen = SCREENS[at] ?? SCREENS[0];
  return (
    <>
      <Spec names={["Stepper"]} source="seg/Stepper.tsx · sm in a row, md as a walker">
        <div className={k.col}>
          <Stepper label="names" valueText={FACES[face]} onPrev={() => turnFace(-1)} onNext={() => turnFace(1)}>
            {FACES[face]}
          </Stepper>
          <Stepper label="Screen" size="md" valueText={`${screen.id} ${screen.title}`} onPrev={() => turnAt(-1)} onNext={() => turnAt(1)}>
            <b>{screen.id}</b> {screen.title}
          </Stepper>
        </div>
      </Spec>
      <Spec names={["Swatch"]} source="swatch/Swatch.tsx · alpha kept, moved">
        <Row>
          <Swatch label="subtitle" of="Brass ledger" value={colors.subtitle} onChange={(v) => setColors((c) => ({ ...c, subtitle: v }))} moved={colors.subtitle !== "#f4e9d0"} />
          <Swatch label="panel" of="Brass ledger" value={colors.panel} onChange={(v) => setColors((c) => ({ ...c, panel: v }))} moved={colors.panel !== "#0d0f0ccc"} />
        </Row>
      </Spec>
    </>
  );
}

export function DeviceSection() {
  const [device, setDevice] = useState<DeviceId>("tv");
  const [safe, setSafe] = useState(false);
  const d = DEVICES[device];
  return (
    <Section id="device">
      <Spec names={["DeviceSwitch", "DeviceShell"]} source="device/DeviceShell.tsx · DeviceSwitch.tsx" wide>
        <div className={k.col}>
          <DeviceSwitch device={device} onDevice={setDevice} safe={safe} onSafe={setSafe} />
          <div className={k.deviceStand}>
            <DeviceShell device={device} title="The Lantern Quarter">
              <div className={k.deviceScreen}>
                {d.w} × {d.h}
              </div>
            </DeviceShell>
          </div>
        </div>
      </Spec>
      <Spec names={["Readout"]} source="device/Readout.tsx · stamps, notes, trail" wide>
        <div className={k.col}>
          <Readout device="tv" stamps={[{ value: "37 px", label: "subtitle" }, { value: "24 px", label: "speaker" }, { value: "32 px", label: "choice" }]} trail={<>Brass ledger <SourceTag kind="fixture" /></>} />
          <Readout device="phone" stamps={[{ value: "16 pt", label: "subtitle" }, { value: "10 pt", label: "speaker" }]} notes={["panel side → under the picture", "choices row → stack"]} />
        </div>
      </Spec>
    </Section>
  );
}
