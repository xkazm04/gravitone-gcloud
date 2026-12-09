"use client";

// A PROPOSAL AUDITIONED (tiger games-making S1, after P19/P14/P21): the owner picks one option or a combination, and sees it as
// Keep would write it - Keep's own refusal where Keep would refuse (@gt/domain/gameAsIf, the one merge), what it changes in
// story words (@gt/domain/gameDiff), what the search says moved (lib/games/audition.ts, on the server: endings, stuck screens
// with the walk that strands, screens and choices newly never reached, kept walks newly failing), and the first line a player
// hears differently past each choice it touches. Play opens the player on the cut from the same walk to the fork, X flipping
// it against the game as it is and O moving to the next option. Keep keeps exactly what was auditioned, against the stamp it
// was auditioned on: a game that moved on since is refused, not kept unseen. Nothing is written until Keep.
//
// Loaded by the proposal's Audition press (./AgentBar.tsx, next/dynamic): the room's first load carries none of it.
import { useEffect, useMemo, useState } from "react";

import type { BranchProposal } from "@gt/domain/game";
import { asIf, combinations } from "@gt/domain/gameAsIf";
import { gameDiff } from "@gt/domain/gameDiff";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { LevelSheet } from "@gt/ui/components/sheet/LevelSheet.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";
import "@gt/ui/keymap/asIfBindings";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { AuditionAnswer, AuditionInput, KeepAuditionedInput, KeptAnswer } from "../_actions/audition.ts";
import type { WalkTo } from "../_player/origin.ts";
import { AsIfPlay } from "./AsIfPlay.tsx";
import { SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import x from "./audition.module.css";

type Act<I, T> = (input: I) => Promise<ActionResult<T>>;
export type AuditionActs = { readonly audition: Act<AuditionInput, AuditionAnswer>; readonly keepAuditioned: Act<KeepAuditionedInput, KeptAnswer> };

const failed = (e: unknown): { readonly ok: false; readonly error: { readonly error: string } } => ({ ok: false, error: { error: e instanceof Error ? e.message : String(e) } });
const sign = (n: number): string => (n > 0 ? `+${n}` : String(n));

export function Audition({ p, acts, onClose, onKept }: { readonly p: BranchProposal; readonly acts: AuditionActs; readonly onClose: () => void; readonly onKept: () => void }) {
  const { m, locked } = useRoom();
  const g = m.view.game;
  const [kept, setKept] = useState<readonly number[]>([0]);
  // Each answer is held under the combination and stamp it was read for; one for another reads as not yet heard.
  const [answer, setAnswer] = useState<{ readonly at: string; readonly heard?: AuditionAnswer; readonly error?: string }>();
  const [keepError, setKeepError] = useState<{ readonly at: string; readonly text: string }>();
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState<{ readonly from: string; readonly walk?: WalkTo }>();
  const key = [...kept].sort((a, b) => a - b).join(",");
  const cut = useMemo(() => (kept.length === 0 ? undefined : asIf(g, { proposal: p.id, kept })), [g, p.id, kept]);
  const diff = useMemo(() => (cut?.ok === true ? gameDiff(g, cut.value) : undefined), [g, cut]);
  const at = `${key} ${g.updatedAt}`;
  const heard = answer?.at === at ? answer.heard : undefined;
  const error = (keepError?.at === at ? keepError.text : undefined) ?? (answer?.at === at ? answer.error : undefined);
  const name = `option ${kept.map((k) => k + 1).join(" + ")}`;

  // The server's half: the search and the first changed lines, read again for every combination and every new stamp.
  useEffect(() => {
    if (cut === undefined || !cut.ok) return;
    let live = true;
    void acts
      .audition({ slug: g.slug, proposalId: p.id, kept: key.split(",").map(Number) })
      .catch(failed)
      .then((r) => {
        if (!live) return;
        setAnswer(r.ok ? { at, heard: r.value } : { at, error: r.error.error });
      });
    return () => {
      live = false;
    };
  }, [acts, g.slug, at, p.id, key, cut]);

  const all = combinations(p.options.length);
  const next = (): void => {
    const i = all.findIndex((c) => c.join(",") === key);
    setKept(all[(i + 1) % all.length] ?? [0]);
  };
  const keep = async (): Promise<void> => {
    if (heard === undefined || busy || locked !== undefined) return;
    setBusy(true);
    setKeepError(undefined);
    const r = await acts.keepAuditioned({ slug: g.slug, proposalId: p.id, kept: [...kept], expectUpdatedAt: heard.base }).catch(failed);
    setBusy(false);
    if (!r.ok) return setKeepError({ at, text: r.error.error });
    onKept();
    onClose();
  };
  const d = heard?.delta;
  return (
    <LevelSheet trail={[{ label: g.title, onPress: onClose }]} here={`Audition ${p.from}`} mode="branchaudition" back="Room" onClose={onClose}>
      <div className={x.sheet} data-role="audition">
        <div className={x.options} role="group" aria-label="options">
          {p.options.map((o, k) => {
            const first = o.find((s) => s.id !== p.from) ?? o[0];
            return <Toggle key={k} label={`${k + 1}${first === undefined ? "" : ` · ${first.id}`}`} name={`option ${k + 1}`} on={kept.includes(k)} onToggle={(on) => setKept((ks) => (on ? [...ks, k] : ks.filter((y) => y !== k)))} />;
          })}
        </div>
        {cut !== undefined && !cut.ok && <ErrorLine message={cut.error.message} live />}
        {error !== undefined && <ErrorLine message={error} live />}
        {cut?.ok === true && (
          <>
            <div className={x.tallies} aria-busy={heard === undefined}>
              {d === undefined ? (
                <Chip label="search" value="…" ghost casing="lower" />
              ) : (
                <>
                  <Tally value={d.states[1]} label="states" />
                  <Chip label="endings" value={`+${d.endings.gained.length} −${d.endings.lost.length}`} tone={d.endings.lost.length > 0 ? "amber" : "neutral"} casing="lower" />
                  <Chip label="stuck" value={sign(d.stuck.added.length - d.stuck.removed.length)} tone={d.stuck.added.length > 0 ? "rose" : "neutral"} casing="lower" />
                  <Chip label="never reached" value={sign(d.unreached.added.length - d.unreached.removed.length)} tone={d.unreached.added.length > 0 ? "amber" : "neutral"} casing="lower" />
                  <Chip label="never open" value={sign(d.neverOffered.added.length - d.neverOffered.removed.length)} tone={d.neverOffered.added.length > 0 ? "amber" : "neutral"} casing="lower" />
                  <Chip label="walks failing" value={sign(d.walks.broken.length - d.walks.fixed.length)} tone={d.walks.broken.length > 0 ? "rose" : "neutral"} casing="lower" />
                  {!d.complete && <Chip label="search" value="partial" tone="amber" casing="lower" />}
                </>
              )}
            </div>
            {d !== undefined && d.stuck.added.length > 0 && (
              <div className={x.row}>
                {d.stuck.added.map((w) => (
                  <Chip key={w.screenId} label="stuck" value={w.screenId} tone="rose" casing="lower" name={`play the walk that strands at ${w.screenId}`} onPress={() => setPlaying({ from: w.screenId, walk: { picks: w.picks, to: w.screenId, ...(w.fails === undefined ? {} : { fails: w.fails }) } })} />
                ))}
              </div>
            )}
            {heard?.first !== undefined && heard.first.length > 0 && (
              <>
                <SectionLabel variant="panel" text="First heard" count={heard.first.filter((f) => !f.same).length} />
                <ul className={x.first}>
                  {heard.first.map((f) => (
                    <li key={`${f.screenId}/${f.choiceId}`} className={x.heard} data-same={f.same ? "" : undefined}>
                      <button type="button" className={x.edge} onClick={() => setPlaying({ from: f.screenId, walk: { picks: f.picks, to: f.screenId, ...(f.fails === undefined ? {} : { fails: f.fails }) } })}>
                        {f.screenId}/{f.choiceId}
                      </button>
                      <span className={x.label}>“{f.label}”</span>
                      {f.same ? (
                        <Chip label="same" casing="lower" />
                      ) : (
                        <span className={x.pair}>
                          <span className={x.was}>
                            <b>{f.before?.at ?? "—"}</b> {f.before?.text ?? ""}
                          </span>
                          <span className={x.now}>
                            <b>{f.after?.at ?? "—"}</b> {f.after?.text ?? ""}
                          </span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {diff !== undefined && diff.screens.length > 0 && (
              <>
                <SectionLabel variant="panel" text="Changes" count={diff.screens.length} />
                <ul className={x.first}>
                  {diff.screens.flatMap((s) =>
                    s.marks.map((k, j) => (
                      <li key={`${s.id}:${j}`} className={x.mark}>
                        <span className={x.edge}>{s.id}</span>
                        <Chip label={k.kind} casing="lower" />
                        <span>{k.text}</span>
                      </li>
                    )),
                  )}
                </ul>
              </>
            )}
          </>
        )}
        <div className={x.acts}>
          <Button label="Play" tone="cyan" size="sm" disabled={cut?.ok !== true} onPress={() => setPlaying({ from: p.from, ...(heard?.from === undefined ? {} : { walk: heard.from }) })} />
          <Button label={`Keep ${kept.map((k) => k + 1).join(" · ")}`} tone="cyan" solid size="sm" disabled={cut?.ok !== true || heard === undefined || locked !== undefined} pending={busy} onPress={() => void keep()} />
          <Button label="Cancel" size="sm" onPress={onClose} />
        </div>
      </div>
      {playing !== undefined && cut?.ok === true && <AsIfPlay before={g} after={cut.value} from={playing.from} walk={playing.walk} name={name} onNext={next} onClose={() => setPlaying(undefined)} />}
    </LevelSheet>
  );
}
