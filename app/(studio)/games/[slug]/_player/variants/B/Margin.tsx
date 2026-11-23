"use client";

// THE OUTER MARGIN (player B): once the lines are read, the screen's options set as marginal notes in the HUD's choice
// shape, numbered as the keys take them. A choice the flags close is shown the way a player meets it - present, dimmed,
// not to be taken - and keeps its condition to the owner's errata slip. An ending is a colophon; a screen with neither
// choices nor an ending says so.
import type { Choice } from "@gt/domain/game";

import type { PlayScreen } from "../../playView.ts";
import b from "./leaf.module.css";

type Props = {
  readonly screen: PlayScreen;
  readonly offered: readonly Choice[];
  readonly done: boolean;
  readonly onChoose: (id: string) => void;
  readonly onRestart: () => void;
};

export function Margin({ screen, offered, done, onChoose, onRestart }: Props) {
  if (!done) return <aside className={b.margin} aria-hidden="true" />;
  if (screen.ending !== undefined)
    return (
      <aside className={b.margin}>
        <div className={b.colophon} data-kind={screen.ending.kind}>
          <span className={b.coloKind}>{screen.ending.kind} ending</span>
          <span className={b.coloName}>{screen.ending.name}</span>
          <span className={b.coloRule} aria-hidden="true">
            ❦
          </span>
          <button type="button" className={b.choice} onClick={onRestart}>
            start again
          </button>
        </div>
      </aside>
    );
  if (screen.choices.length === 0)
    return (
      <aside className={b.margin}>
        <span className={b.dead}>no choices and no ending</span>
      </aside>
    );
  const open = new Set(offered.map((c) => c.id));
  let n = 0;
  return (
    <aside className={b.margin}>
      <ol className={b.options} aria-label="Choices">
        {screen.choices.map((c, i) => {
          const can = open.has(c.id);
          const key = can ? ++n : undefined;
          return (
            <li key={c.id} className={b.option} style={{ ["--i" as string]: i }}>
              <button
                type="button"
                className={b.choice}
                data-locked={can ? undefined : ""}
                disabled={!can}
                onClick={() => onChoose(c.id)}
                aria-keyshortcuts={key !== undefined && key <= 9 ? String(key) : undefined}
              >
                <span className={b.key} aria-hidden="true">
                  {key ?? "–"}
                </span>
                <span className={b.label}>{c.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
