"use client";

// THE CHANNEL ON THE MONITOR, OPEN FOR TWEAKING (spark games S3, the console direction): every parameter of its HUD as
// a control showing its value (./params.ts) - the faces, the three type sizes, the panel's shape, place and width, the
// choices' shape and layout, the six colours - each change live on the monitor beside it. A moved control is marked
// amber; reset returns the channel to the proposal. Every change goes through `onTweak` (useLook's acts.tweak).
import { Button } from "@gt/ui/components/button/Button.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";
import { Swatch } from "@gt/ui/components/swatch/Swatch.tsx";

import type { HudColors, HudStyle } from "@gt/domain/gameLook";

import { hudFamily } from "../../_fonts/family.ts";
import { RangeRow, StepRow } from "./controls.tsx";
import { COLORS, GROUPS, moved as movedOf, PARAMS } from "./params.ts";
import e from "./editor.module.css";

export type ChannelEditorProps = {
  readonly n: number;
  /** The proposal, and the channel as the desk draws it (tweaked, else the proposal). */
  readonly hud: HudStyle;
  readonly style: HudStyle;
  readonly onTweak: (next: HudStyle | null) => void;
};

export function ChannelEditor({ n, hud, style, onTweak }: ChannelEditorProps) {
  const moved = movedOf(hud, style);
  const setColor = (k: keyof HudColors, v: string): void => onTweak({ ...style, colors: { ...style.colors, [k]: v } });
  return (
    <section className={e.editor} aria-label={`Channel ${n} controls`}>
      <header className={e.head}>
        <b className={e.n}>{n}</b>
        <span className={e.name}>{hud.name}</span>
        {moved.size > 0 && <SourceTag kind="session" value={moved.size} />}
        {moved.size > 0 && (
          <span className={e.reset}>
            <Button label="reset" size="sm" onPress={() => onTweak(null)} />
          </span>
        )}
      </header>
      {GROUPS.map((g) => (
        <fieldset key={g} className={e.group}>
          <legend className={e.legend}>{g}</legend>
          {PARAMS.filter((p) => p.group === g).map((p) =>
            p.kind === "step" ? (
              <StepRow key={p.id} p={p} value={p.get(style)} onChange={(v) => onTweak(p.set(style, v))} moved={moved.has(p.id)} {...(p.face === true ? { family: hudFamily(p.get(style) as HudStyle["fonts"]["display"]) } : {})} />
            ) : (
              <RangeRow key={p.id} p={p} name={hud.name} value={p.get(style)} onChange={(v) => onTweak(p.set(style, v))} moved={moved.has(p.id)} />
            ),
          )}
        </fieldset>
      ))}
      <fieldset className={e.group}>
        <legend className={e.legend}>colour</legend>
        <div className={e.swatches}>
          {COLORS.map((c) => (
            <Swatch key={c.key} label={c.label} of={hud.name} value={style.colors[c.key]} onChange={(v) => setColor(c.key, v)} moved={moved.has(`color:${c.key}`)} />
          ))}
        </div>
      </fieldset>
    </section>
  );
}
