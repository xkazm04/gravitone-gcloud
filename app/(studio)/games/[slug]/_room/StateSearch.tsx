"use client";

// THE STATE SEARCH IN THE ROOM (spark game-engine WP-E): every position a player can be in, searched on a press (lib/games/check.ts,
// one at a time per server), and the walks the owner and the agent keep. A stuck state, an ending and a kept walk each
// carry the picks that lead there, so each one plays. AN UNFINISHED SEARCH SAYS UNKNOWN: what it found is true, and what it
// did not find means nothing, so no screen is called unreached and no empty list is called safe.
//
// The answer is kept for the visit, outside the inspector, which is built anew for every screen in hand.
import { Fragment, useMemo, useState, useSyncExternalStore } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { playTest, type WalkFault, type WalkResult } from "@gt/domain/gameExplore";

import { leverCounts } from "../../../../../lib/games/mechanics.ts";
import type { GameChecked } from "../_actions/staging.ts";
import type { WalkTo } from "../_player/origin.ts";
import type { RoomActs } from "./acts.ts";
import { Picture, SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import { fmt } from "./words.ts";
import ak from "./ask.module.css";
import k from "./search.module.css";

type Held = { readonly running: boolean; readonly found?: GameChecked; readonly error?: string };
const HELD = new Map<string, Held>();
const subs = new Set<() => void>();
const IDLE: Held = { running: false };
const put = (slug: string, h: Held): void => {
  HELD.set(slug, h);
  for (const fn of subs) fn();
};
const subscribe = (fn: () => void): (() => void) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

async function search(slug: string, check: RoomActs["check"]): Promise<void> {
  const was = HELD.get(slug);
  if (was?.running === true) return;
  put(slug, { ...was, running: true });
  const r = await check({ slug }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
  put(slug, r.ok ? { running: false, found: r.value } : { running: false, ...(was?.found === undefined ? {} : { found: was.found }), error: r.error.error });
}

/** The most rows of one list: a broken gate can leave a player stuck on hundreds of screens. */
const ROWS = 30;
const CLEARED = 6;

export function StateSearch() {
  const { m, acts, refresh, locked } = useRoom();
  const g = m.view.game;
  const slug = g.slug;
  const h = useSyncExternalStore(subscribe, () => HELD.get(slug) ?? IDLE, () => IDLE);
  const [error, setError] = useState<string>();
  const walks = useMemo(() => (g.tests ?? []).map((t) => ({ t, r: playTest(g, t) })), [g]);
  const x = h.found;
  const drop = async (id: string): Promise<void> => {
    setError(undefined);
    const r = await acts.dropWalk({ slug, id });
    if (r.ok) refresh();
    else setError(r.error.error);
  };
  const endings = m.endings.length;
  // The engine's levers the game pulls (ten-ideas 2), counted as the agent's `check` counts them.
  const lv = useMemo(() => leverCounts(g), [g]);
  const levers: readonly (readonly [string, number])[] = [["locked", lv.locked], ["timed", lv.timed], ["once", lv.once], ["checks", lv.checks], ["live", lv.live], ["lines with a condition", lv.conditionalLines]];
  return (
    <div className={k.search} data-role="state-search">
      <SectionLabel variant="panel" text="Levers" />
      <dl className={k.facts} data-role="levers">
        {levers.map(([w, n]) => (
          <Fragment key={w}>
            <dt>{w}</dt>
            <dd data-tone={n === 0 ? "unknown" : undefined}>{fmt(n)}</dd>
          </Fragment>
        ))}
      </dl>
      <SectionLabel variant="panel" text="Every way through" {...(x === undefined ? {} : { count: `${fmt(x.states)} states` })} />
      <div className={k.top}>
        {x !== undefined && <Chip label={x.complete ? "complete" : "not finished"} tone={x.complete ? "emerald" : "amber"} casing="lower" />}
        {x !== undefined && x.updatedAt !== g.updatedAt && <Chip label="before the last edit" tone="amber" ghost casing="lower" />}
        <Button label={x === undefined ? "search" : "search again"} size="sm" tone="cyan" pending={h.running} onPress={() => void search(slug, acts.check)} />
      </div>
      {h.error !== undefined && <ErrorLine message={h.error} live />}
      {x !== undefined && (
        <dl className={k.facts}>
          <dt>stuck</dt>
          <dd data-tone={x.stuck.length > 0 ? "bad" : x.complete ? "ok" : "unknown"}>{x.stuck.length > 0 ? `${x.stuck.length} ${x.stuck.length === 1 ? "screen" : "screens"}${x.complete ? "" : ", more unknown"}` : x.complete ? "nowhere" : "unknown"}</dd>
          <dt>endings reached</dt>
          <dd data-tone={x.endings.length === endings ? "ok" : x.complete ? "bad" : "unknown"}>{`${x.endings.length} of ${endings}${x.complete || x.endings.length === endings ? "" : ", the rest unknown"}`}</dd>
          <dt>never reached</dt>
          <dd data-tone={!x.complete ? "unknown" : x.unreached.length > 0 ? "bad" : "ok"}>{!x.complete ? "unknown" : x.unreached.length === 0 ? "none" : x.unreached.join(" ")}</dd>
          <dt>never open</dt>
          <dd data-tone={!x.complete ? "unknown" : x.neverOffered.length > 0 ? "bad" : "ok"}>{!x.complete ? "unknown" : x.neverOffered.length === 0 ? "none" : x.neverOffered.join(" ")}</dd>
          {x.cleared.length > 0 && (
            <>
              <dt>may strand, cleared</dt>
              <dd data-tone="ok">{x.cleared.length > CLEARED ? `${x.cleared.length} screens` : x.cleared.join(" ")}</dd>
            </>
          )}
        </dl>
      )}
      {x !== undefined && x.stuck.length > 0 && <SectionLabel variant="panel" text="Stuck" count={x.stuck.length} />}
      {x?.stuck.slice(0, ROWS).map((w) => <WalkRow key={w.screenId} screenId={w.screenId} walk={{ picks: w.picks, to: "end", ...(w.fails === undefined ? {} : { fails: w.fails }) }} tone="bad" />)}
      {x !== undefined && x.stuck.length > ROWS && <span className={k.more}>+{x.stuck.length - ROWS}</span>}
      {x !== undefined && x.endings.length > 0 && <SectionLabel variant="panel" text="Endings" count={x.endings.length} />}
      {x?.endings.slice(0, ROWS).map((w) => <WalkRow key={w.screenId} screenId={w.screenId} walk={{ picks: w.picks, to: "end", ...(w.fails === undefined ? {} : { fails: w.fails }) }} />)}
      <SectionLabel variant="panel" text="Kept walks" count={walks.length === 0 ? 0 : `${walks.filter((w) => w.r.pass).length} of ${walks.length} hold`} />
      {error !== undefined && <ErrorLine message={error} live />}
      {walks.map(({ t, r }) => (
        <div key={t.id} className={k.kept} data-role="kept-walk">
          <WalkRow name={t.name} screenId={r.screenId ?? t.expect.screen ?? m.start} walk={{ picks: t.picks, ...(t.expect.screen === undefined ? {} : { to: t.expect.screen }) }} {...(r.pass ? {} : { tone: "bad" as const })} />
          <span className={k.keptFoot}>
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
      ))}
    </div>
  );
}

/** Why a kept walk no longer holds. */
function faultWords(f: WalkFault, r: WalkResult, when: (x: { readonly all: Extract<WalkFault, { kind: "flags" }>["failed"] }) => string): string {
  if (f.kind === "pick-closed") return `pick ${f.index + 1}, ${f.pick}, is not open on ${r.screenId ?? "the start"}`;
  return f.kind === "screen" ? `ends on ${r.screenId ?? "no screen"}, not ${f.expected}` : `expected: ${when({ all: f.failed }).replace(/^only if /, "")}`;
}

/** A walk that plays: where it stands, how many picks lead there, and the player at its end on a press. */
function WalkRow({ name, screenId, walk, tone }: { readonly name?: string; readonly screenId: string; readonly walk: WalkTo; readonly tone?: "bad" }) {
  const { m, picture, play } = useRoom();
  const title = m.screen.get(screenId)?.title ?? "";
  return (
    <button type="button" className={k.walk} data-role="walk" data-tone={tone} aria-label={`play the walk to ${screenId} ${title}`} onClick={() => play(screenId, walk)}>
      <Picture pic={picture(screenId)} width={320} alt="" className={k.walkPic} />
      <span>
        <span className={k.walkName}>{name ?? title}</span>
        <span className={k.walkAt}>
          {screenId} · {walk.picks.length} {walk.picks.length === 1 ? "pick" : "picks"}
        </span>
      </span>
      <span className={k.play} aria-hidden="true">
        play
      </span>
    </button>
  );
}
