"use client";

// READ AN ENDING STRAIGHT THROUGH (tiger S2, pool P12): beside a stuck screen or an ending in Checks, Read opens the search's walk
// to it as one continuous script - each screen, who says what, the choice taken and how its roll fell - played on the game as
// it is now with its failed rolls (@gt/domain/gameRead), so it reads the branch the search found. A line pressed opens the
// production page's line editor in place (./ScriptLine.tsx Editor), on that visit's line. Loaded with Checks, never before.
import { Fragment, useMemo, useState } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { readRoute } from "@gt/domain/gameRead";

import type { WalkTo } from "../_player/origin.ts";
import { useRoom } from "./RoomContext.tsx";
import { Editor } from "./ScriptLine.tsx";
import ak from "./ask.module.css";
import r from "./read.module.css";

export function ReadRoute({ screenId, walk }: { readonly screenId: string; readonly walk: WalkTo }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={r.read} data-role="read-route">
      <button type="button" className={ak.small} aria-expanded={open} aria-label={`read the walk to ${screenId}`} onClick={() => setOpen((o) => !o)}>
        {open ? "close" : "read"}
      </button>
      {open && <Script walk={walk} />}
    </div>
  );
}

function Script({ walk }: { readonly walk: WalkTo }) {
  const { m, locked } = useRoom();
  const g = m.view.game;
  const read = useMemo(() => readRoute(g, walk), [g, walk]);
  const [editing, setEditing] = useState<string>();
  if (read === undefined) return null;
  const lines = read.entries.filter((e) => e.kind === "line").length;
  const choices = read.entries.filter((e) => e.kind === "choice");
  const failed = choices.filter((e) => e.roll?.ok === false).length;
  return (
    <div className={r.script} aria-label={`script to ${read.screenId ?? "the start"}`}>
      <span className={r.head}>
        <Chip label={`${lines} lines`} casing="lower" />
        <Chip label={`${choices.length} choices`} casing="lower" />
        {failed > 0 && <Chip label={`${failed} failed`} tone="amber" casing="lower" />}
        {read.closed !== undefined && <Chip label={`pick ${read.closed.index + 1}, ${read.closed.pick}, is not open on ${read.screenId ?? "the start"}`} tone="rose" casing="lower" />}
      </span>
      <ol className={r.entries}>
        {read.entries.map((e, i) => {
          const visit = i === 0 || read.entries[i - 1]?.step !== e.step;
          const title = m.screen.get(e.screen)?.title ?? "";
          if (e.kind === "choice")
            return (
              <li key={`c ${e.step}`} className={r.choice}>
                <span aria-hidden="true">→</span> {e.label}
                {e.roll?.ok === false && <Chip label="failed" tone="amber" casing="lower" />}
              </li>
            );
          const key = `${e.step} ${e.lineId}`;
          const line = g.screens.find((s) => s.id === e.screen)?.lines.find((l) => l.id === e.lineId);
          return (
            <Fragment key={key}>
              {visit && (
                <li className={r.screen}>
                  <b>{e.screen}</b> {title}
                </li>
              )}
              <li className={r.line}>
                <span className={r.speaker}>{m.roleName(e.roleId)}</span>
                {editing === key && line !== undefined ? (
                  <Editor screenId={e.screen} line={line} onDone={() => setEditing(undefined)} />
                ) : (
                  <button type="button" className={r.text} disabled={locked !== undefined} aria-label={`edit ${e.screen} ${e.lineId}: ${e.text}`} onClick={() => setEditing(key)}>
                    {e.text}
                  </button>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
