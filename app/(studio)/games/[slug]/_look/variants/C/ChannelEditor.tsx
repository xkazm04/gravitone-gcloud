"use client";

// THE CHANNEL ON THE MONITOR, OPEN FOR TWEAKING (console direction): every parameter of its HUD as a control showing
// its value (./params.ts) - the faces, the three type sizes, the panel's shape, place and width, the choices' shape
// and layout, the six colours - each change live on the monitor beside it. A moved control is marked amber; reset
// returns the channel to the proposal. The tweak lives on this desk only (./useTweaks).
import { Button } from "@gt/ui/components/button/Button.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";

import type { HudColors, HudStyle } from "@gt/domain/gameLook";

import { hudFamily } from "../../../../_fonts/family.ts";
import { RangeRow, StepRow, Swatch } from "./controls.tsx";
import { COLORS, GROUPS, PARAMS } from "./params.ts";
import e from "./editor.module.css";

export function ChannelEditor({ n, hud, style, moved, onSet, onReset }: { readonly n: number; readonly hud: HudStyle; readonly style: HudStyle; readonly moved: ReadonlySet<string>; readonly onSet: (h: HudStyle) => void; readonly onReset: () => void }) {
  const setColor = (k: keyof HudColors, v: string): void => onSet({ ...style, colors: { ...style.colors, [k]: v } });
  return (
    <section className={e.editor} aria-label={`Channel ${n} controls`}>
      <header className={e.head}>
        <b className={e.n}>{n}</b>
        <span className={e.name}>{hud.name}</span>
        {moved.size > 0 && <SourceTag kind="session" value={moved.size} />}
        {moved.size > 0 && (
          <span className={e.reset}>
            <Button label="reset" size="sm" onPress={onReset} />
          </span>
        )}
      </header>
      {GROUPS.map((g) => (
        <fieldset key={g} className={e.group}>
          <legend className={e.legend}>{g}</legend>
          {PARAMS.filter((p) => p.group === g).map((p) =>
            p.kind === "step" ? (
              <StepRow key={p.id} p={p} value={p.get(style)} onChange={(v) => onSet(p.set(style, v))} moved={moved.has(p.id)} {...(p.face === true ? { family: hudFamily(p.get(style) as HudStyle["fonts"]["display"]) } : {})} />
            ) : (
              <RangeRow key={p.id} p={p} name={hud.name} value={p.get(style)} onChange={(v) => onSet(p.set(style, v))} moved={moved.has(p.id)} />
            ),
          )}
        </fieldset>
      ))}
      <fieldset className={e.group}>
        <legend className={e.legend}>colour</legend>
        <div className={e.swatches}>
          {COLORS.map((c) => (
            <Swatch key={c.key} label={c.label} name={hud.name} value={style.colors[c.key]} onChange={(v) => setColor(c.key, v)} moved={moved.has(`color:${c.key}`)} />
          ))}
        </div>
      </fieldset>
    </section>
  );
}
