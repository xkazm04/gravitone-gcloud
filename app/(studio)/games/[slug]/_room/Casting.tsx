"use client";

// THE VOICES DEPARTMENT IS CASTING (spark games S2 WP6a). Per role: an audition round, receipt first (./Ask.tsx; the
// production casting round owned by the game role, lib/games/cast.ts), then its candidates, each with its play mark -
// a candidate is picked only after it was heard (the round's own rule: no play, no pick) - and the pick, whose create
// job writes the role's voice when it ends. Over the whole game: "record uncovered", one receipt for every line with no
// take whose role has a cast voice. The narrator speaks in the catalog's narration voice and is not cast.
import { useState } from "react";

import { EarButton } from "@gt/ui/components/audio/EarButton.tsx";
import { useEar } from "@gt/ui/components/audio/useEar.ts";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { isCast, NARRATOR } from "@gt/domain/game";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import { Ask, GameAskButton, viewOfReceipt, type AskConfirmed, type AskView } from "./Ask.tsx";
import { JobMark } from "./JobMark.tsx";
import { useLive, useRoom } from "./RoomContext.tsx";
import k from "./ask.module.css";

/** A casting round is billed in ElevenLabs credits; its receipt's $0 is the option's fallback. */
const CREDITS = { creditsFallback: true } as const;

/** One role's casting: its voice, its newest round's candidates, and the next round's receipt. */
export function Casting({ roleId }: { readonly roleId: string }) {
  const { m, acts, refresh, locked } = useRoom();
  const live = useLive();
  const ear = useEar();
  const [heard, setHeard] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [roundId, setRoundId] = useState<string | undefined>(undefined);
  if (roleId === NARRATOR) return null;
  const role = m.view.game.roles.find((r) => r.id === roleId);
  if (role === undefined) return null;
  const slug = m.view.game.slug;
  const round = live.rounds[roleId];

  const price = async (on: boolean): Promise<ActionResult<AskView>> => {
    const r = await acts.voiceRound({ slug, roleId, mode: on ? "live" : "dry", ...(roundId === undefined ? {} : { roundId }) });
    if (!r.ok) return r;
    setRoundId(r.value.roundId);
    const receipt = r.value.kind === "stale" ? r.value.fresh : r.value.receipt;
    return { ok: true, value: viewOfReceipt(receipt, `${role.name}: audition`, CREDITS) };
  };
  const confirm = async (v: AskView, on: boolean): Promise<ActionResult<AskConfirmed>> => {
    const r = await acts.voiceRound({ slug, roleId, mode: on ? "live" : "dry", token: v.token, ...(roundId === undefined ? {} : { roundId }) });
    if (!r.ok) return r;
    if (r.value.kind === "stale") return { ok: true, value: { kind: "stale", fresh: viewOfReceipt(r.value.fresh, `${role.name}: audition`, CREDITS) } };
    setRoundId(undefined);
    return { ok: true, value: { kind: "launched" } };
  };
  const play = (id: string, href: string): void => {
    ear.toggle(href);
    setHeard((h) => (h[id] === undefined ? { ...h, [id]: new Date().toISOString() } : h));
  };
  const pick = async (candidateId: string): Promise<void> => {
    if (round === undefined || busy) return;
    setBusy(true);
    setError(undefined);
    const at = heard[candidateId];
    const r = await acts.pickVoice({ roundJobId: round.jobId, candidateId, mode: round.dry ? "dry" : "live", ...(at === undefined ? {} : { heardAt: at }) });
    setBusy(false);
    if (r.ok) refresh();
    else setError(r.error.error);
  };
  const picked = round?.pick?.candidateId;
  return (
    <div className={k.cast} data-role="casting">
      <span className={k.figures}>
        {role.voiceId === undefined ? <Chip label="not cast" tone="amber" casing="lower" /> : <Chip label={isCast(role) ? "cast" : "dry stand-in"} tone={isCast(role) ? "emerald" : "amber"} casing="lower" name={`cast voice ${role.voiceId}`} />}
      </span>
      {round !== undefined && <JobMark job={round} />}
      {round?.candidates.map((c) => {
        const href = c.url;
        const on = picked === c.id;
        return (
          <div key={c.id} className={k.cand} data-picked={on ? "" : undefined}>
            <EarButton state={ear.stateOf(href)} name={`${c.label} for ${role.name}`} onPress={() => play(c.id, href)} />
            <span className={k.grow}>{c.label}</span>
            {on ? (
              <Chip label="picked" tone="emerald" casing="lower" />
            ) : (
              <button type="button" className={k.small} disabled={locked !== undefined || busy || picked !== undefined || heard[c.id] === undefined} aria-label={`pick ${c.label} for ${role.name}`} onClick={() => void pick(c.id)}>
                pick
              </button>
            )}
          </div>
        );
      })}
      {round?.pick !== undefined && <JobMark job={round.pick} />}
      {ear.failed !== null && <ErrorLine message={ear.failed} />}
      {error !== undefined && <ErrorLine message={error} live />}
      <Ask label={round === undefined ? "audition" : "audition again"} price={price} confirm={confirm} rereads />
    </div>
  );
}

/** Every line with no take whose role has a cast voice, as one receipt. */
export function RecordUncovered() {
  const { m, acts } = useRoom();
  return <GameAskButton label="record uncovered" ask={() => acts.askUncovered({ slug: m.view.game.slug })} />;
}
