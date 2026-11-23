"use client";

// ONE SCREEN ON ONE TARGET (console direction). A TV and a desktop draw the shared frame (../../../../_look/HudFrame),
// so the HUD here is exactly the HUD the Look department previews - on the TV with the pad's buttons in place of the
// number keys (./pad.module.css restyles the frame's own key marks; no second frame). A phone in portrait cannot hold
// a landscape frame, so it re-flows (./PhoneHud). `safe` lays the target's limits over the screen: the TV's action-
// and title-safe areas, the phone's notch, home bar and thumb reach.
import type { ReactNode } from "react";

import type { HudStyle } from "@gt/domain/gameLook";

import { HudFrame, type HudChoice } from "../../../../_look/HudFrame.tsx";
import type { DeviceId } from "./devices.ts";
import { PhoneHud } from "./PhoneHud.tsx";
import p from "./pad.module.css";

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
};

function TvSafe() {
  return (
    <div className={p.safe} aria-hidden="true">
      <span className={p.action}>
        <b>action 93%</b>
      </span>
      <span className={p.title}>
        <b>title 90%</b>
      </span>
    </div>
  );
}

export function DeviceScreen({ device, feed, safe, width = 1280 }: { readonly device: DeviceId; readonly feed: ScreenFeed; readonly safe: boolean; readonly width?: number }) {
  if (device === "phone") return <PhoneHud feed={feed} safe={safe} width={Math.min(width, 640)} />;
  const frame = (
    <HudFrame
      hud={feed.hud}
      picture={feed.picture}
      alt={feed.alt}
      absent={feed.absent}
      speaker={feed.speaker}
      text={feed.text}
      choices={feed.choices}
      {...(feed.onChoose === undefined ? {} : { onChoose: feed.onChoose })}
      {...(feed.onAdvance === undefined ? {} : { onAdvance: feed.onAdvance })}
      width={width}
      className={p.frame}
    >
      {feed.over}
    </HudFrame>
  );
  return (
    <div className={p.screen} data-pad={device === "tv" ? "" : undefined}>
      {frame}
      {safe && device === "tv" && <TvSafe />}
    </div>
  );
}
