"use client";

// WHAT THE STORY PROMISES, IN CHECKS (tiger L1): each promise the game holds with what the last search proved of it - holds,
// broken (the walk that breaks it plays on a press, failed rolls included), never exercised, unknown - and the agent's drafts
// waiting on the owner's keep. Under them, the never-promises a re-done reading or a pin suggests, each kept on one press
// through the door's own rule (lib/games/promises.ts). Mounted by ./StateSearch.tsx, itself loaded lazily, so none of this
// reaches the room's first load. The keep and drop acts are optional until the room's acts carry them.
import { useMemo, useState } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import type { GamePromise } from "@gt/domain/game";
import { promiseCandidates } from "@gt/domain/gamePromise";
import type { PromiseProof, PromiseState } from "@gt/domain/gamePromiseSearch";
import type { Readings } from "@gt/domain/gameReadings";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { DropPromiseInput, KeepPromiseInput } from "../_actions/promises.ts";
import type { WalkTo } from "../_player/origin.ts";
import type { RoomActs } from "./acts.ts";
import { Picture, SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import ak from "./ask.module.css";
import k from "./search.module.css";

type PromiseActs = { readonly keepPromise?: (i: KeepPromiseInput) => Promise<ActionResult<string>>; readonly dropPromise?: (i: DropPromiseInput) => Promise<ActionResult<string>> };

const TONE: Record<PromiseState, "emerald" | "rose" | "amber" | "neutral"> = { holds: "emerald", broken: "rose", "never-exercised": "amber", unknown: "neutral" };
const WORD: Record<PromiseState, string> = { holds: "holds", broken: "broken", "never-exercised": "never exercised", unknown: "unknown" };

export function Promises({ proofs, readings, settled, stale }: { readonly proofs?: readonly PromiseProof[]; readonly readings?: Readings; readonly settled: readonly string[]; readonly stale: boolean }) {
  const { m, acts, refresh, locked, picture, play } = useRoom();
  const g = m.view.game;
  const own = acts as RoomActs & PromiseActs;
  const [error, setError] = useState<string>();
  const held = g.promises ?? [];
  const candidates = useMemo(() => promiseCandidates(g, readings, settled), [g, readings, settled]);
  if (held.length === 0 && candidates.length === 0) return null;
  const press = async (f: () => Promise<ActionResult<string>> | undefined): Promise<void> => {
    setError(undefined);
    const r = await f();
    if (r === undefined) return;
    if (r.ok) refresh();
    else setError(r.error.error);
  };
  const row = (p: GamePromise, proof: PromiseProof | undefined) => {
    const walk: WalkTo | undefined = proof?.walk === undefined ? undefined : { picks: proof.walk.picks, to: "end", ...(proof.walk.fails === undefined ? {} : { fails: proof.walk.fails }) };
    const at = proof?.walk?.screenId ?? p.holds.screen;
    return (
      <div key={p.id} className={k.kept} data-role="promise" data-kept={p.kept === true ? "" : undefined}>
        {walk === undefined ? (
          <span className={k.walkName}>{p.says}</span>
        ) : (
          <button type="button" className={k.walk} data-role="walk" data-tone="bad" aria-label={`play the walk that breaks ${p.id} at ${at}`} onClick={() => play(at, walk)}>
            <Picture pic={picture(at)} width={320} alt="" className={k.walkPic} />
            <span>
              <span className={k.walkName}>{p.says}</span>
              <span className={k.walkAt}>
                {at} · {walk.picks.length} {walk.picks.length === 1 ? "pick" : "picks"}
                {walk.fails === undefined ? "" : ` · ${walk.fails.length} failed`}
              </span>
            </span>
            <span className={k.play} aria-hidden="true">
              play
            </span>
          </button>
        )}
        <span className={k.keptFoot}>
          <Chip label={p.holds.kind} value={p.holds.screen} tone="cyan" ghost casing="lower" />
          {p.kept !== true && <Chip label="draft" tone="violet" casing="lower" />}
          {proof !== undefined && <Chip label={WORD[proof.state]} value={proof.otherwise === undefined ? String(proof.met) : `${proof.met} · ${proof.otherwise}`} tone={TONE[proof.state]} ghost={stale} casing="lower" />}
          {proof?.gap !== undefined && <span className={k.fault}>{proof.gap}</span>}
          {p.kept !== true && own.keepPromise !== undefined && (
            <button type="button" className={ak.small} disabled={locked !== undefined} aria-label={`keep the promise ${p.id}`} onClick={() => void press(() => own.keepPromise?.({ slug: g.slug, id: p.id }))}>
              keep
            </button>
          )}
          {own.dropPromise !== undefined && (
            <button type="button" className={ak.small} disabled={locked !== undefined} aria-label={`drop the promise ${p.id}`} onClick={() => void press(() => own.dropPromise?.({ slug: g.slug, id: p.id }))}>
              drop
            </button>
          )}
        </span>
      </div>
    );
  };
  const broken = (proofs ?? []).filter((p) => p.state === "broken").length;
  return (
    <>
      <SectionLabel variant="panel" text="Promises" count={proofs === undefined ? held.length : `${broken} broken of ${held.length}`} />
      {error !== undefined && <ErrorLine message={error} live />}
      {held.map((p) => row(p, proofs?.find((x) => x.id === p.id)))}
      {candidates.map((c) => (
        <div key={c.id} className={k.kept} data-role="promise-candidate">
          <span className={k.walkName}>{c.says}</span>
          <span className={k.keptFoot}>
            <Chip label="never" value={c.holds.screen} tone="cyan" ghost casing="lower" />
            {own.keepPromise !== undefined && (
              <button
                type="button"
                className={ak.small}
                disabled={locked !== undefined}
                aria-label={`keep as a promise: ${c.says}`}
                onClick={() => void press(() => own.keepPromise?.({ slug: g.slug, draft: { says: c.says, holds: c.holds, from: { picks: [...c.from.picks], ...(c.from.fails === undefined ? {} : { fails: [...c.from.fails] }) }, id: c.id } }))}
              >
                must not
              </button>
            )}
          </span>
        </div>
      ))}
    </>
  );
}
