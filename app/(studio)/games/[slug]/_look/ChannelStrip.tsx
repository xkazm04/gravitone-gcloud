"use client";

// ONE HUD PROPOSAL AS A CHANNEL STRIP (spark games S3, the console direction): the desk's overview of a channel - its
// number and name (in its own display face), its idea, a scope (the HUD live over the screen in hand; pressed, the
// channel goes to the monitor and its controls open in the editor), its settings read off in one glance, its colours
// as a row of lamps, and the arm: arming a channel is the owner's pick. A tweak marks the strip `session`; a tuned
// HUD carries the number of the proposal it was tuned from. Its drawn ornaments (S3 WP-L3) show in the scope, and
// stand-in ornaments are marked `dry`; they are drawn from the channel editor (./ChannelEditor.tsx), where there is
// room for the receipt (WP-L4, the Director's call). A short desk draws it as a row (./strip.module.css).
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";

import { HUD_FONT_FACTS, type HudStyle } from "@gt/domain/gameLook";

import { hudFamily } from "../../_fonts/family.ts";
import { HudFrame } from "./HudFrame.tsx";
import { COLORS } from "./params.ts";
import s from "./strip.module.css";

export type StripScreen = { readonly picture?: string | undefined; readonly absent: string; readonly speaker?: string | undefined; readonly text?: string | undefined; readonly ground?: "plain" | undefined };

export type ChannelStripProps = {
  readonly n: number;
  readonly hud: HudStyle;
  readonly style: HudStyle;
  readonly tweaks: number;
  /** A stand-in, not the agent's: tagged `fixture`. */
  readonly fixture?: boolean;
  /** A tuned HUD: the channel number of the proposal it was tuned from. */
  readonly tunedFrom?: number | undefined;
  readonly armed: boolean;
  /** A read-only game: the arm is off. */
  readonly disabled?: boolean;
  readonly monitored: boolean;
  readonly screen: StripScreen;
  readonly onArm: () => void;
  readonly onMonitor: () => void;
};

export function ChannelStrip({ n, hud, style, tweaks, fixture = false, tunedFrom, armed, disabled = false, monitored, screen, onArm, onMonitor }: ChannelStripProps) {
  return (
    <li className={s.strip} data-armed={armed ? "" : undefined} data-monitored={monitored ? "" : undefined} aria-label={`Channel ${n}, ${hud.name}`}>
      <header className={s.head}>
        <span className={s.ch}>
          <b>{n}</b>
          {tunedFrom !== undefined && (
            <i className={s.tuned} role="img" aria-label={`tuned from channel ${tunedFrom}`}>
              ↳{tunedFrom}
            </i>
          )}
          {fixture && <SourceTag kind="fixture" />}
          {hud.round !== undefined && <i className={s.round}>round {hud.round}</i>}
          {monitored && <i className={s.onAir}>monitor</i>}
          {tweaks > 0 && <SourceTag kind="session" value={tweaks} />}
        </span>
        <b className={s.name} style={{ fontFamily: hudFamily(style.fonts.display) }}>
          {hud.name}
        </b>
        <span className={s.idea}>{hud.idea}</span>
      </header>
      <button type="button" className={s.scope} onClick={onMonitor} aria-pressed={monitored} aria-label={`${hud.name} on the monitor`}>
        <HudFrame hud={style} picture={screen.picture} alt="" absent={screen.absent} speaker={screen.speaker} text={screen.text} width={480} ground={screen.ground} />
      </button>
      <dl className={s.reads}>
        <div>
          <dt>type</dt>
          <dd>
            <span style={{ fontFamily: hudFamily(style.fonts.display) }}>{HUD_FONT_FACTS[style.fonts.display].name}</span>
            <span style={{ fontFamily: hudFamily(style.fonts.text) }}>{HUD_FONT_FACTS[style.fonts.text].name}</span>
          </dd>
        </div>
        <div>
          <dt>panel</dt>
          <dd>
            {style.panel.shape} · {style.panel.position} · {Math.round(style.panel.width * 100)}%
          </dd>
        </div>
        <div>
          <dt>choices</dt>
          <dd>
            {style.choices.shape} · {style.choices.layout}
          </dd>
        </div>
      </dl>
      <span className={s.lamps} role="img" aria-label={`Colours: ${COLORS.map((c) => `${c.label} ${style.colors[c.key]}`).join(", ")}`}>
        {COLORS.map((c) => (
          <i key={c.key} className={s.lamp} style={{ background: style.colors[c.key] }} />
        ))}
      </span>
      <footer className={s.foot}>
        <Button label={armed ? "armed" : "arm"} size="sm" tone="cyan" solid={armed} disabled={disabled} onPress={onArm} />
        {hud.ornaments !== undefined && <Chip label={Object.values(hud.ornaments).some((o) => o?.dry === true) ? "ornaments · dry" : "ornaments"} casing="lower" />}
      </footer>
    </li>
  );
}
