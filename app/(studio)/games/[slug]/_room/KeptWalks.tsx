"use client";

// THE KEPT WALKS IN CHECKS (spark game-engine WP-E; tiger C1 adds pins): every saved walk played on the game as it is written
// now, with its failed rolls, so a walk through a failed check replays as it fell. A PIN is a walk the owner kept from play
// with a note: it fails until the story is fixed and guards it afterwards, and it lists here with its note, verbatim. Each row
// plays on a press to where its walk ends. Mounted by ./StateSearch.tsx, whose lists these rows sit under.
import { useMemo, useState } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import type { GameTest } from "@gt/domain/game";
import { playTest, type WalkFault, type WalkResult } from "@gt/domain/gameWalk";

import type { WalkTo } from "../_player/origin.ts";
import { Picture, SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import ak from "./ask.module.css";
import k from "./search.module.css";

type When = (x: { readonly all: Extract<WalkFault, { kind: "flags" }>["failed"] }) => string;

/** Why a kept walk does not hold, in the story's ids. */
export function faultWords(f: WalkFault, r: WalkResult, when: When): string {
  const at = r.screenId ?? "the start";
  switch (f.kind) {
    case "pick-closed":
      return `pick ${f.index + 1}, ${f.pick}, is not open on ${at}`;
    case "screen":
      return `ends on ${r.screenId ?? "no screen"}, not ${f.expected}`;
    case "flags":
      return `expected: ${when({ all: f.failed }).replace(/^only if /, "")}`;
    case "offered":
      return `${f.choice} is open on ${at}`;
    case "not-offered":
      return `${f.choice} is not open on ${at}`;
    case "spoken":
      return `${f.line} is said on ${at}`;
  }
}

/** The walk the player opens at: its picks, its failed rolls, and the screen it is kept at. */
export const walkToOf = (t: GameTest): WalkTo => ({ picks: t.picks, ...(t.expect.screen === undefined ? {} : { to: t.expect.screen }), ...(t.fails === undefined ? {} : { fails: t.fails }) });

export function KeptWalks() {
  const { m, acts, refresh, locked, picture, play } = useRoom();
  const g = m.view.game;
  const [error, setError] = useState<string>();
  const walks = useMemo(() => (g.tests ?? []).map((t) => ({ t, r: playTest(g, t) })), [g]);
  const drop = async (id: string): Promise<void> => {
    setError(undefined);
    const r = await acts.dropWalk({ slug: g.slug, id });
    if (r.ok) refresh();
    else setError(r.error.error);
  };
  return (
    <>
      <SectionLabel variant="panel" text="Kept walks" count={walks.length === 0 ? 0 : `${walks.filter((w) => w.r.pass).length} of ${walks.length} hold`} />
      {error !== undefined && <ErrorLine message={error} live />}
      {walks.map(({ t, r }) => {
        const screenId = r.screenId ?? t.expect.screen ?? m.start;
        const title = m.screen.get(screenId)?.title ?? "";
        return (
          <div key={t.id} className={k.kept} data-role="kept-walk" data-pin={t.note === undefined ? undefined : ""}>
            <button type="button" className={k.walk} data-role="walk" data-tone={r.pass ? undefined : "bad"} aria-label={`play the walk to ${screenId} ${title}`} onClick={() => play(screenId, walkToOf(t))}>
              <Picture pic={picture(screenId)} width={320} alt="" className={k.walkPic} />
              <span>
                <span className={k.walkName}>{t.name}</span>
                <span className={k.walkAt}>
                  {screenId} · {t.picks.length} {t.picks.length === 1 ? "pick" : "picks"}
                  {t.fails === undefined ? "" : ` · ${t.fails.length} failed`}
                </span>
              </span>
              <span className={k.play} aria-hidden="true">
                play
              </span>
            </button>
            {t.note !== undefined && <q className={k.walkAt}>{t.note}</q>}
            <span className={k.keptFoot}>
              {t.note !== undefined && <Chip label="pin" tone="violet" casing="lower" />}
              <Chip label={r.pass ? "pass" : "fail"} tone={r.pass ? "emerald" : "rose"} casing="lower" />
              {r.faults.map((f, i) => (
                <span key={i} className={k.fault}>
                  {faultWords(f, r, m.when)}
                </span>
              ))}
              <button type="button" className={ak.small} disabled={locked !== undefined} aria-label={`drop the walk ${t.name}`} onClick={() => void drop(t.id)}>
                drop
              </button>
            </span>
          </div>
        );
      })}
    </>
  );
}
