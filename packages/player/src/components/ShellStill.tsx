"use client";

import type { HudStyle } from "@gt/domain/gameLook";
import { DEFAULT_PREFS } from "@gt/domain/gameSave";
import { useMemo, useRef, type CSSProperties } from "react";

import type { PageView } from "../shell/pages.ts";
import { formOf, skinOf, type Device, type Faces } from "../shell/skin.ts";
import { shellSheets } from "../shells/guard.css.ts";
import { Shadow } from "./Shadow.tsx";
import { Shell, type ShellActs } from "./Shell.tsx";

// A PAGE TO LOOK AT (spark game-engine WP-B3): the tree, the sheets and the colours the player draws a page with, and no player.
// There is nothing in it to play sound, read a pad or keep a save, and it is `inert`: no focus goes in, no key and no
// pointer, and a screen reader passes it by, so whoever mounts it gives it its one name. `at` moves the item in hand, and
// the page moves with it as it would under a thumb.

const BOX: CSSProperties = { position: "absolute", inset: 0, contain: "strict", containerType: "size", background: "#000" };
const none = (): void => undefined;
const NO_ACTS: ShellActs = { hold: none, take: none, setPref: none, back: none };

export type ShellStillProps = {
  readonly view: PageView;
  readonly device: Device;
  readonly hud?: HudStyle | undefined;
  readonly faces: Faces;
  /** As GamePlayer's. */
  readonly sheet?: string | undefined;
  /** The item in hand; absent = the one the page opens on. */
  readonly at?: number | undefined;
  readonly still: boolean;
};

export function ShellStill({ view, device, hud, faces, sheet, at, still }: ShellStillProps) {
  const root = useRef<HTMLElement>(null);
  const skin = useMemo(() => skinOf(hud, faces, formOf(device), DEFAULT_PREFS), [hud, faces, device]);
  const sheets = useMemo(() => shellSheets(sheet), [sheet]);
  return (
    <div style={BOX} inert>
      <Shadow sheets={sheets}>
        <Shell ref={root} key={view.page} view={view} device={device} still={still} skin={skin} at={at} live={false} sheet={sheet} acts={NO_ACTS} />
      </Shadow>
    </div>
  );
}
