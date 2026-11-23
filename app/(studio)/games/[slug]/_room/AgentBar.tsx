"use client";

// THE AGENT BAR, on top of the room as the winner placed it (games-story-tree-r2 C/1 room.css 69-120): who is at the
// game, the last turn, what the agent proposes, the composer, and the production's MADE and STUCK lines. The relay
// (games.say / games.turn, lib/games/relay.ts) and the keep / remove acts are WP6's, so this bar reads only what the
// game holds - its branch proposals - and draws the rest as it is: no turn read, the composer and the acts off.
import { memo } from "react";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Field } from "@gt/ui/components/field/Field.tsx";

import { useRoom } from "./RoomContext.tsx";
import { fmt } from "./words.ts";
import a from "./agent.module.css";

type Prop = { readonly id: string; readonly kind: string; readonly words: string; readonly kept?: string; readonly planned: boolean };

/** The proposals the game holds, else the three kinds the agent proposes, drawn planned. */
function proposals(list: readonly { readonly id: string; readonly from: string; readonly options: readonly unknown[]; readonly kept?: readonly number[] }[]): readonly Prop[] {
  if (list.length === 0) {
    return [
      { id: "branch", kind: "branch", words: "three branches from a screen", planned: true },
      { id: "art", kind: "receipt", words: "pictures · 2 more variants", planned: true },
      { id: "lines", kind: "receipt", words: "lines · a take per line", planned: true },
    ];
  }
  return list.slice(-3).map((p) => ({ id: p.id, kind: "branch", words: `${p.options.length} branches from ${p.from}`, planned: false, ...(p.kept === undefined ? {} : { kept: `kept ${p.kept.map((k) => k + 1).join(" · ")}` }) }));
}

export const AgentBar = memo(function AgentBar() {
  const { m, s, dispatch } = useRoom();
  const v = m.view;
  const d = v.departments;
  const props = proposals(v.game.proposals ?? []);
  return (
    <section className={a.dock} data-role="agent-bar" aria-label="Agent">
      <div className={a.left}>
        <div className={a.status}>
          <Chip label="agent" tone="violet" dot casing="lower" />
          <Chip label="no agent" ghost casing="lower" />
          <span className={a.turn}>no turns yet</span>
        </div>
        <div className={a.propsRow}>
          <span className={a.propsHead}>Proposes</span>
          <ul className={a.props}>
            {props.map((p) => (
              <li key={p.id} className={a.prop} data-planned={p.planned ? "" : undefined} aria-label={`${p.kind}: ${p.words}${p.planned ? ", planned" : ""}`}>
                <span className={a.kind}>{p.kind}</span>
                <span className={a.words}>{p.words}</span>
                <span className={a.acts}>
                  {p.planned ? (
                    <span className={a.planned}>planned</span>
                  ) : (
                    <>
                      {p.kept !== undefined && <span className={a.kept}>{p.kept}</span>}
                      <button type="button" className={a.pbtn} disabled aria-label={`keep ${p.words}, planned`}>
                        keep
                      </button>
                      <button type="button" className={a.pbtn} disabled aria-label={`remove ${p.words}, planned`}>
                        remove
                      </button>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className={a.right}>
        <form className={a.composer} onSubmit={(e) => e.preventDefault()}>
          <Field label="Direction for the agent" value="" onChange={() => undefined} placeholder={`direction · ${s.sel}`} skin={a.field} disabled maxLength={240} />
          <Button label="Send" solid size="sm" disabled submit />
        </form>
        <div className={a.sum}>
          <div className={a.made}>
            <span className={a.key}>made</span>
            <span className={a.val}>
              {fmt(d.screens)} screens · {fmt(d.lines)} lines · {fmt(d.drawn)} pictures
            </span>
          </div>
          <button type="button" className={a.stuck} onClick={() => dispatch({ type: "lens", lens: "voices" })}>
            <span className={a.key}>stuck</span>
            <span className={a.val}>
              {d.waiting.lines === 0 ? (
                "nothing waits"
              ) : (
                <>
                  <b>{fmt(d.waiting.lines)} takes</b> wait on <b>{d.waiting.voices} voices</b>
                </>
              )}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
});
