// THE HARDWARE AROUND A SCREEN (spark games S3, the console direction): a TV's bezel on its foot, a phone's body with
// its notch and home bar, a desktop window with its title bar and size. The shell fits the nearest size container
// (cqw / cqh) at its target's aspect, so the same screen stands on any bench, and a switch of target re-enters the
// hardware (a keyed element) rather than morphing one into another. The screen inside is the caller's; the screen box
// is itself a size container, so what stands in it can size to it.
import type { ReactNode } from "react";

import { DEVICES, type DeviceId } from "./devices.ts";
import s from "./Device.module.css";

export function DeviceShell({ device, title, children }: { readonly device: DeviceId; readonly title: string; readonly children: ReactNode }) {
  const d = DEVICES[device];
  if (device === "phone")
    return (
      <div key="phone" className={s.phone} role="group" aria-label={`${d.name} ${d.w} × ${d.h}`}>
        <div className={s.phoneScreen}>
          {children}
          <i className={s.notch} aria-hidden="true" />
          <i className={s.home} aria-hidden="true" />
        </div>
      </div>
    );
  if (device === "desktop")
    return (
      <div key="desktop" className={s.window} role="group" aria-label={`${d.name} window ${d.w} × ${d.h}`}>
        <div className={s.titleBar} aria-hidden="true">
          <i className={s.light} data-c="rose" />
          <i className={s.light} data-c="amber" />
          <i className={s.light} data-c="emerald" />
          <span className={s.winTitle}>{title}</span>
          <span className={s.winSize}>
            {d.w} × {d.h}
          </span>
        </div>
        <div className={s.winScreen}>{children}</div>
      </div>
    );
  return (
    <div key="tv" className={s.tv} role="group" aria-label={`${d.name} ${d.w} × ${d.h}`}>
      <div className={s.bezel}>
        <div className={s.tvScreen}>{children}</div>
        <i className={s.led} aria-hidden="true" />
      </div>
      <i className={s.foot} aria-hidden="true" />
    </div>
  );
}
