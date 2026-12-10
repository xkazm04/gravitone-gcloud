"use client";

// THE STATE SEARCH IN THE ROOM (spark game-engine WP-E): every position a player can be in, searched on a press (lib/games/check.ts,
// one at a time per server), and the walks the owner and the agent keep. A stuck state, an ending and a kept walk each
// carry the picks that lead there, so each one plays. AN UNFINISHED SEARCH SAYS UNKNOWN: what it found is true, and what it
// did not find means nothing, so no screen is called unreached and no empty list is called safe.
//
// The answer is kept for the visit (./searchHeld.ts). What the search reads of the choices (tiger C3) is tallied here, and
// each re-done choice and echo is a walk that plays to where it shows, which the owner fixes or settles as written. What the
// story promises (tiger L1) lists under them, ./Promises.tsx.
import dynamic from "next/dynamic";
import { Fragment, useMemo, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { readingKey, type Echo, type Redone } from "@gt/domain/gameReadings";

import { leverCounts } from "../../../../../lib/games/mechanics.ts";
import type { WalkTo } from "../_player/origin.ts";
import { KeptWalks } from "./KeptWalks.tsx";
import { Picture, SectionLabel } from "./Parts.tsx";
import { Promises } from "./Promises.tsx";
import { useRoom } from "./RoomContext.tsx";
import { search, settledNow, useHeld } from "./searchHeld.ts";
import { fmt } from "./words.ts";
import ak from "./ask.module.css";
import k from "./search.module.css";

const ReadRoute = dynamic(() => import("./ReadRoute.tsx").then((x) => x.ReadRoute), { ssr: false });

/** The most rows of one list: a broken gate can leave a player stuck on hundreds of screens. */
const ROWS = 30;
const CLEARED = 6;

export function StateSearch() {
  const { m, acts } = useRoom();
  const g = m.view.game;
  const slug = g.slug;
  const h = useHeld(slug);
  const x = h.found;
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
          <dt>decides</dt>
          <dd data-tone={x.readings.decides === undefined ? "unknown" : undefined}>{x.readings.decides === undefined ? "unknown" : `${x.readings.decides.length} of ${x.readings.weighed ?? 0} choices`}</dd>
          <dt>re-done</dt>
          <dd data-tone={tone(x.readings.redone.length)}>{tally(x.readings.redone, x.settled)}</dd>
          <dt>echo</dt>
          <dd data-tone={tone(x.readings.echoes.length)}>{tally(x.readings.echoes, x.settled)}</dd>
          {x.cleared.length > 0 && (
            <>
              <dt>may strand, cleared</dt>
              <dd data-tone="ok">{x.cleared.length > CLEARED ? `${x.cleared.length} screens` : x.cleared.join(" ")}</dd>
            </>
          )}
        </dl>
      )}
      {x !== undefined && <Readings redone={x.readings.redone} echoes={x.readings.echoes} settled={x.settled} />}
      <Promises settled={x?.settled ?? []} stale={x !== undefined && x.updatedAt !== g.updatedAt} {...(x === undefined ? {} : { proofs: x.promises, readings: x.readings })} />
      {x !== undefined && x.stuck.length > 0 && <SectionLabel variant="panel" text="Stuck" count={x.stuck.length} />}
      {x?.stuck.slice(0, ROWS).map((w) => {
        const walk: WalkTo = { picks: w.picks, to: "end", ...(w.fails === undefined ? {} : { fails: w.fails }) };
        return (
          <Fragment key={w.screenId}>
            <WalkRow screenId={w.screenId} walk={walk} tone="bad" />
            <ReadRoute screenId={w.screenId} walk={walk} />
          </Fragment>
        );
      })}
      {x !== undefined && x.stuck.length > ROWS && <span className={k.more}>+{x.stuck.length - ROWS}</span>}
      {x !== undefined && x.endings.length > 0 && <SectionLabel variant="panel" text="Endings" count={x.endings.length} />}
      {x?.endings.slice(0, ROWS).map((w) => {
        const walk: WalkTo = { picks: w.picks, to: "end", ...(w.fails === undefined ? {} : { fails: w.fails }) };
        return (
          <Fragment key={w.screenId}>
            <WalkRow screenId={w.screenId} walk={walk} />
            <ReadRoute screenId={w.screenId} walk={walk} />
          </Fragment>
        );
      })}
      <KeptWalks />
    </div>
  );
}

const tone = (n: number): "ok" | "warn" => (n === 0 ? "ok" : "warn");
/** How many readings stand, and how many of them the owner settled as written. */
function tally(xs: readonly (Redone | Echo)[], settled: readonly string[]): string {
  const kept = xs.filter((r) => settled.includes(readingKey(r))).length;
  return xs.length === 0 ? "none" : `${xs.length - kept}${kept > 0 ? ` · ${kept} as written` : ""}`;
}

/** Each re-done choice and echo: a walk to where it shows, what it writes, and the owner's settle. */
function Readings({ redone, echoes, settled }: { readonly redone: readonly Redone[]; readonly echoes: readonly Echo[]; readonly settled: readonly string[] }) {
  const { m, acts, locked } = useRoom();
  const slug = m.view.game.slug;
  const [error, setError] = useState<string>();
  const settle = acts.settleReading;
  const all = [...redone, ...echoes].sort((a, b) => Number(settled.includes(readingKey(a))) - Number(settled.includes(readingKey(b))));
  if (all.length === 0) return null;
  const press = async (key: string, on: boolean): Promise<void> => {
    setError(undefined);
    const r = await settle({ slug, key, on });
    if (r.ok) settledNow(slug, r.value);
    else setError(r.error.error);
  };
  const choice = (screenId: string, id: string) => m.screen.get(screenId)?.choices.find((c) => c.id === id);
  return (
    <>
      <SectionLabel variant="panel" text="Re-done and echoes" count={all.filter((r) => !settled.includes(readingKey(r))).length} />
      {error !== undefined && <ErrorLine message={error} live />}
      {all.slice(0, ROWS).map((r) => {
        const key = readingKey(r);
        const kept = settled.includes(key);
        const echo = "sibling" in r;
        const c = choice(r.screenId, r.choiceId);
        const what = echo ? `${c?.label ?? r.choiceId} · ${choice(r.screenId, r.sibling)?.label ?? r.sibling}` : (c?.label ?? r.choiceId);
        return (
          <div key={key} className={k.kept} data-role="reading" data-kept={kept ? "" : undefined}>
            <WalkRow name={what} screenId={r.screenId} walk={{ picks: r.witness.picks, to: "end", ...(r.witness.fails === undefined ? {} : { fails: r.witness.fails }) }} />
            <span className={k.keptFoot}>
              <Chip label={echo ? "echo" : "re-done"} value={echo ? `${r.choiceId} · ${r.sibling}` : `${r.choiceId} ${r.positions}/${r.open}`} tone="amber" ghost={kept} casing="lower" />
              {!echo && (c?.sets ?? []).map((a, i) => (
                <span key={i} className={k.note}>
                  {m.sets(a)}
                </span>
              ))}
              <button type="button" className={ak.small} disabled={locked !== undefined} aria-label={`${kept ? "reopen" : "settle as written"} ${key}`} onClick={() => void press(key, !kept)}>
                {kept ? "reopen" : "as written"}
              </button>
            </span>
          </div>
        );
      })}
      {all.length > ROWS && <span className={k.more}>+{all.length - ROWS}</span>}
    </>
  );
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
