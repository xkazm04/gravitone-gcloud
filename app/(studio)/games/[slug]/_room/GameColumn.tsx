"use client";

// THE ROOM'S CONTEXT COLUMN (spark games S2 WP5): beside the spine, on @gt/ui's NavColumn - the material every
// route's column stands on - the game (its pill), its departments as lenses with their counts, and its acts with the
// one the stage is in lit. A department is a lens on the same stage, not a page, so its rows are buttons; Rules opens its
// desk over the room (./RulesDesk.tsx), as the staging desk is opened.
import { memo } from "react";
import { NavColumn, NavGroup } from "@gt/ui/components/navcolumn/NavColumn.tsx";
import { RoomGlyph, type RoomGlyphName } from "@gt/ui/components/glyph/RoomGlyph.tsx";
import { MECHANIC_IDS } from "@gt/domain/gameMechanics";

import { Picture } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import type { Lens } from "./state.ts";
import { fmt, roman } from "./words.ts";
import c from "./column.module.css";

type Dept = { readonly lens: Lens; readonly label: string; readonly glyph: RoomGlyphName; readonly count: string; readonly spoken: string; readonly tone?: "amber" | "ok" };

export const GameColumn = memo(function GameColumn({ hereAct, onAct }: { readonly hereAct: number; readonly onAct: (act: number) => void }) {
  const { m, s, dispatch, picture } = useRoom();
  const v = m.view;
  const d = v.departments;
  const cast = v.speakers.filter((x) => x.cast).length;
  const depts: readonly Dept[] = [
    { lens: "story", label: "Story", glyph: "graph", count: fmt(d.screens), spoken: `${d.screens} screens` },
    { lens: "pictures", label: "Pictures", glyph: "production", count: `${fmt(d.variants)}/${fmt(d.screens * 3)}`, spoken: `${d.variants} of ${d.screens * 3} variants` },
    { lens: "voices", label: "Voices", glyph: "wave", count: `${cast}/${v.speakers.length}`, spoken: `${cast} of ${v.speakers.length} voices cast`, ...(cast < v.speakers.length ? { tone: "amber" as const } : {}) },
    { lens: "flags", label: "Flags", glyph: "ventures", count: fmt(d.flags), spoken: `${d.flags} flags` },
    { lens: "checks", label: "Checks", glyph: "contract", count: fmt(v.findings.length), spoken: `${v.findings.length} findings`, ...(v.findings.length === 0 ? { tone: "ok" as const } : {}) },
    { lens: "look", label: "Look", glyph: "tokens", count: `${v.look.hud.length}·${v.look.art.length}`, spoken: `${v.look.hud.length} HUD styles, ${v.look.art.length} art styles` },
  ];
  const on = Object.keys(v.game.mechanics ?? {}).length;
  const beats = v.game.screens.filter((x) => x.landmark !== undefined).length;
  const concept = v.game.concepts.find((x) => x.picked === true) ?? v.game.concepts[0];
  return (
    <NavColumn as="aside" className={c.column} title="Games" label={v.game.title} component="GameColumn">
      <div className={c.pill}>
        <Picture pic={picture(m.start)} width={320} alt="" className={c.pillPic} lazy={false} />
        <div className={c.pillText}>
          <b>{v.game.title}</b>
          {concept !== undefined && <span>{concept.look.split(".")[0]?.toLowerCase()}</span>}
        </div>
      </div>
      <NavGroup label="Production">
        {depts.map((x) => (
          <li key={x.lens} className={c.li}>
            <button
              type="button"
              className={c.dept}
              data-role="dept"
              aria-current={s.lens === x.lens ? "true" : undefined}
              onClick={() => dispatch({ type: "lens", lens: x.lens })}
            >
              <RoomGlyph name={x.glyph} className={c.mark} />
              {x.label}
              <span className={c.count} data-tone={x.tone} aria-label={x.spoken}>
                {x.count}
              </span>
            </button>
          </li>
        ))}
        <li className={c.li}>
          <button type="button" className={c.dept} data-role="dept" aria-current={s.rules ? "true" : undefined} onClick={() => dispatch({ type: "rules", open: true })}>
            <RoomGlyph name="controls" className={c.mark} />
            Rules
            <span className={c.count} aria-label={`${on} of ${MECHANIC_IDS.length} mechanics on`}>
              {on}/{MECHANIC_IDS.length}
            </span>
          </button>
        </li>
        {(v.game.mechanics?.heart !== undefined || v.game.mechanics?.world !== undefined) && (
          <li className={c.li}>
            <button type="button" className={c.dept} data-role="dept" aria-current={s.heart ? "true" : undefined} onClick={() => dispatch({ type: "heart", open: true })}>
              <RoomGlyph name="strengths" className={c.mark} />
              Heart
              <span className={c.count} aria-label={`${beats} beats`}>
                {beats}
              </span>
            </button>
          </li>
        )}
      </NavGroup>
      <NavGroup label="Acts">
        {v.acts.map((a) => {
          const first = m.screen.get(a.first);
          return (
            <li key={a.act} className={c.li}>
              <button type="button" className={c.act} aria-current={a.act === hereAct ? "true" : undefined} onClick={() => onAct(a.act)}>
                <span className={c.actNo}>{roman(a.act)}</span>
                <span className={c.actName}>{first?.title ?? a.first}</span>
                <span className={c.actCount} aria-label={`${a.screens} screens`}>
                  {a.screens}
                </span>
                <span className={c.bar} aria-hidden="true">
                  <i />
                </span>
              </button>
            </li>
          );
        })}
      </NavGroup>
    </NavColumn>
  );
});
