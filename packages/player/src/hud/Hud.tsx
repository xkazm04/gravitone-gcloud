"use client";

import { lazy, Suspense, type CSSProperties, type RefObject } from "react";

import type { MediaResolver } from "../media.ts";
import { formOf, type Device } from "../shell/skin.ts";
import { HUD_SAY } from "../words.ts";
import { HUD_CSS } from "./hud.css.ts";
import type { Face, Meter } from "./counters.ts";
import { MeterMark } from "./Meter.tsx";
import { Shadow } from "../components/Shadow.tsx";

// THE HUD'S LAYER (spark game-mechanics WP-2): the notices of a move over the story, the counters beside the pause menu, the
// trust page over everything but the engine's questions. It holds nothing: ../components/GamePlayer.tsx says what is up.

const SHEETS = [HUD_CSS];
/** The height of the counters' strip under the pause menu, of the player's box; the shell is drawn above it. */
export const COUNTER_STRIP = { landscape: "9cqh", portrait: "13cqh" } as const;
const TrustPage = lazy(() => import("./TrustPage.tsx").then((m) => ({ default: m.TrustPage })));

export type HudProps = {
  readonly device: Device;
  readonly skin: Readonly<Record<string, string>>;
  readonly still: boolean;
  /** The story is told, with its words up: notices may show. */
  readonly telling: boolean;
  /** The pause menu is open: the counters stand beside it. */
  readonly paused: boolean;
  readonly arrived: number;
  readonly notices: readonly string[];
  readonly counters: readonly Meter[];
  /** The trust page is open with these faces. */
  readonly trust?: readonly Face[] | undefined;
  readonly media: MediaResolver;
  readonly cap: string;
  readonly onClose: () => void;
  readonly layer: RefObject<HTMLDivElement | null>;
};

export function Hud({ device, skin, still, telling, paused, arrived, notices, counters, trust, media, cap, onClose, layer }: HudProps) {
  return (
    <Shadow sheets={SHEETS} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <div ref={layer} className="hud" data-form={formOf(device)} data-still={still ? "" : undefined} style={skin as CSSProperties}>
        {telling && notices.length > 0 && (
          <ul key={arrived} className="notices" role="status">
            {notices.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        {paused && trust === undefined && counters.length > 0 && (
          <ul className="counters" aria-label={HUD_SAY.counters} style={{ "--strip": COUNTER_STRIP[formOf(device)] } as CSSProperties}>
            {counters.map((m) => (
              <li key={m.flag}>
                <span className="label" aria-hidden="true">
                  {m.label}
                </span>
                <MeterMark m={m} />
              </li>
            ))}
          </ul>
        )}
        {trust !== undefined && (
          <Suspense fallback={null}>
            <TrustPage faces={trust} media={media} cap={cap} onClose={onClose} />
          </Suspense>
        )}
      </div>
    </Shadow>
  );
}
