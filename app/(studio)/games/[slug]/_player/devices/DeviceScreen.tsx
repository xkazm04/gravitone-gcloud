"use client";

// ONE SCREEN ON ONE TARGET (spark games S3, the console direction): the shared frame (../../_look/HudFrame) in the
// target's form - landscape on a TV and a desktop, the portrait re-flow on a phone - so the HUD here is exactly the HUD
// the Look department previews. On a TV the choices carry the pad's buttons as their caps (A B X Y in their usual
// hues, the shoulders as pills) and the line ends on A; on a phone the line ends on "tap". `safe` lays the target's
// limits over the screen: the TV's action- and title-safe areas, the phone's notch, home bar and thumb reach.
import type { ReactNode } from "react";

import type { DeviceId } from "@gt/ui/components/device/devices.ts";

import type { HudStyle } from "@gt/domain/gameLook";

import { HudFrame, type HudChoice } from "../../_look/HudFrame.tsx";
import { formOf, PAD } from "./target.ts";
import p from "./screen.module.css";

export type ScreenFeed = {
  readonly hud?: HudStyle | undefined;
  readonly picture?: string | undefined;
  readonly alt: string;
  readonly absent: string;
  readonly speaker?: string | undefined;
  readonly text?: string | undefined;
  readonly choices: readonly HudChoice[];
  readonly onChoose?: (id: string) => void;
  readonly onAdvance?: () => void;
  /** Drawn over the picture: an ending's card. */
  readonly over?: ReactNode;
  /** With no picture, a flat ground in the HUD's colours (../../_look/HudFrame.tsx `ground`). */
  readonly ground?: "plain" | undefined;
};

function PadCap({ n }: { readonly n: number }) {
  const b = PAD[n - 1];
  return b === undefined ? null : (
    <span className={p.cap} data-b={b}>
      {b}
    </span>
  );
}

function TvSafe() {
  return (
    <div className={p.limits} aria-hidden="true">
      <span className={p.action}>
        <b>action 93%</b>
      </span>
      <span className={p.title}>
        <b>title 90%</b>
      </span>
    </div>
  );
}

function PhoneLimits() {
  return (
    <div className={p.limits} aria-hidden="true">
      <span className={p.top}>
        <b>notch</b>
      </span>
      <span className={p.reach}>
        <b>thumb reach</b>
      </span>
      <span className={p.bottom} />
    </div>
  );
}

/** A target's limits, laid over whatever stands on its screen. */
export function Limits({ device }: { readonly device: DeviceId }) {
  return device === "tv" ? <TvSafe /> : device === "phone" ? <PhoneLimits /> : null;
}

export function DeviceScreen({ device, feed, safe, width = 1280 }: { readonly device: DeviceId; readonly feed: ScreenFeed; readonly safe: boolean; readonly width?: number }) {
  const pad = device === "tv";
  const choices = pad ? feed.choices.map((c) => (c.key === undefined ? c : { ...c, cap: <PadCap n={c.key} /> })) : feed.choices;
  const advance = pad ? <PadCap n={1} /> : device === "phone" ? "tap" : undefined;
  return (
    <div className={p.screen}>
      <HudFrame
        hud={feed.hud}
        form={formOf(device)}
        picture={feed.picture}
        alt={feed.alt}
        absent={feed.absent}
        speaker={feed.speaker}
        text={feed.text}
        choices={choices}
        {...(feed.onChoose === undefined ? {} : { onChoose: feed.onChoose })}
        {...(feed.onAdvance === undefined ? {} : { onAdvance: feed.onAdvance, ...(advance === undefined ? {} : { advance }) })}
        width={device === "phone" ? Math.min(width, 640) : width}
        className={p.frame}
        ground={feed.ground}
      >
        {feed.over}
      </HudFrame>
      {safe && <Limits device={device} />}
    </div>
  );
}
