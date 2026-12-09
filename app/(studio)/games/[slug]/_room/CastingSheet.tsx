"use client";

// A SPEAKER'S CASTING, OPEN (spark game-engine WP-V2): its rounds on the casting board (@gt/ui Audition) across the room,
// with what stands around one - the voice it has now, the brief, the earlier rounds, the receipt that records it and the
// ask for another. The next speaker is one choice away, because a cast is judged in one sitting.
//
// The rounds are read for the open speaker alone, and again when its line in the live read moves (lib/games/castRead.ts
// `stamp`): a clip that lands, a slate the agent files, a voice that was made. A voice is heard once a clip of it has
// played to its end; the time is kept for the visit and goes with the pick, which is refused without it.
import { useEffect, useState } from "react";

import { Audition } from "@gt/ui/components/audition/Audition.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Select } from "@gt/ui/components/field/Field.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { LevelSheet } from "@gt/ui/components/sheet/LevelSheet.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { AUDITION } from "@gt/ui/keymap/auditionBindings";
import type { SlateRoundView } from "@gt/domain/voiceSlate";

import type { GameCasting } from "../../../../../lib/games/castRead.ts";
import type { SlateLaunch } from "../../../../../lib/producers/voiceSlateRound.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { Ask, type AskConfirmed, type AskView } from "./Ask.tsx";
import { AskRound } from "./AskRound.tsx";
import { CastVoice, heldBy, speakerName } from "./Casting.tsx";
import { JobWord } from "./JobMark.tsx";
import { isOpen } from "./jobs.ts";
import { useLive, useRoom } from "./RoomContext.tsx";
import k from "./casting.module.css";

/** When each voice was first heard to a clip's end, by game, speaker and voice, for the visit. */
const HEARD = new Map<string, string>();

/** A round's receipt: its characters. The plan bills credits at no declared rate, so there is no dollar figure. */
const viewOf = (r: SlateLaunch, name: string, n: number): AskView => {
  const receipt = r.kind === "stale" ? r.fresh : r.receipt;
  const reason = receipt.lines.find((l) => l.unpricedReason !== undefined)?.unpricedReason;
  const buys = r.bill.candidates.filter((c) => c.characters > 0);
  return { token: receipt.token, what: `${name}, round ${n} · ${buys.map((c) => `${c.name} ${c.characters}`).join(" · ")}`, units: r.bill.characters, unit: "characters", usd: null, ...(reason === undefined ? {} : { unpricedReason: reason }) };
};

/** What the newest round can still have recorded, as the press that asks for its receipt; undefined when nothing. After
 *  a first recording it can only be live: silence is not recorded twice, nor over a voice. */
export function recordLabel(r: SlateRoundView): string | undefined {
  if (r.job === undefined) return "record the round";
  if (!["done", "failed", "cancelled"].includes(r.job.state)) return undefined;
  if (r.job.dry) return "record it live";
  return r.bill.characters > 0 ? "record what is missing" : undefined;
}

type Read = { readonly roleId: string; readonly casting?: GameCasting; readonly error?: string };

export function CastingSheet({ roleId, onRole, onClose }: { readonly roleId: string; readonly onRole: (id: string) => void; readonly onClose: () => void }) {
  const { m, acts, refresh, locked } = useRoom();
  const live = useLive();
  const g = m.view.game;
  const slug = g.slug;
  const name = speakerName(g, roleId);
  const held = heldBy(g, roleId);
  const [read, setRead] = useState<Read | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  // A cast that was written moves no voice event: the speaker's own voice is part of what the board shows.
  const stamp = `${live.casting[roleId]?.stamp ?? ""} ${held?.voiceId ?? ""}`;
  useEffect(() => {
    let current = true;
    acts.casting({ slug, roleId }).then(
      (r) => current && setRead(r.ok ? { roleId, casting: r.value } : (was) => ({ ...(was?.roleId === roleId ? was : { roleId }), error: r.error.error })),
      (e: unknown) => current && setRead({ roleId, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      current = false;
    };
  }, [acts, slug, roleId, stamp]);

  const casting = read?.roleId === roleId ? read.casting : undefined;
  const rounds = casting?.rounds ?? [];
  const last = rounds.at(-1);
  const round = rounds.find((r) => r.slateId === shown) ?? last;
  const heardKey = (voiceId: string): string => `${slug}/${roleId}/${voiceId}`;

  const price = async (r: SlateRoundView, on: boolean): Promise<ActionResult<AskView>> => {
    const a = await acts.recordSlate({ slug, roleId, slateId: r.slateId, mode: on ? "live" : "dry" });
    return a.ok ? { ok: true, value: viewOf(a.value, name, r.n) } : a;
  };
  const confirm = async (r: SlateRoundView, v: AskView, on: boolean): Promise<ActionResult<AskConfirmed>> => {
    const a = await acts.recordSlate({ slug, roleId, slateId: r.slateId, mode: on ? "live" : "dry", token: v.token });
    if (!a.ok) return a;
    return { ok: true, value: a.value.kind === "stale" ? { kind: "stale", fresh: viewOf(a.value, name, r.n) } : { kind: "launched" } };
  };
  const board = (r: SlateRoundView) => {
    const voiceId = casting?.cast.find((id) => r.candidates.some((c) => c.voices.some((x) => x.id === id)));
    const making = casting?.making;
    return (
      <Audition
        key={`${roleId}/${r.slateId}`}
        who={name}
        round={r}
        cast={voiceId === undefined ? undefined : { voiceId, word: held?.voiceDry === true ? "picked" : "cast" }}
        making={making === undefined ? undefined : { voiceId: making.voiceId, state: isOpen(making.state) ? "running" : "failed", ...(making.error === undefined ? {} : { error: making.error }) }}
        heard={r.candidates.flatMap((c) => c.voices.map((x) => x.id)).filter((id) => HEARD.has(heardKey(id)))}
        onHeard={(id) => void HEARD.set(heardKey(id), new Date().toISOString())}
        {...(locked === undefined
          ? {
              onMark: async (mark) => {
                const a = await acts.markVoice({ slug, roleId, slateId: r.slateId, ...mark });
                return a.ok ? undefined : a.error.error;
              },
              onPick: async (id) => {
                const at = HEARD.get(heardKey(id));
                const a = await acts.pickSlate({ slug, roleId, slateId: r.slateId, voiceId: id, ...(at === undefined ? {} : { heardAt: at }) });
                if (!a.ok) return a.error.error;
                refresh();
                return undefined;
              },
            }
          : {})}
      />
    );
  };
  const label = last === undefined || locked !== undefined ? undefined : recordLabel(last);
  return (
    <LevelSheet trail={[{ label: g.title, onPress: onClose }, { label: "Voices", onPress: onClose }]} here={`Casting ${name}`} mode={AUDITION} back="Room" onClose={onClose}>
      <div className={k.casting} data-role="casting-sheet">
        <div className={k.top}>
          <Select label="speaker" options={m.voices.map((v) => ({ value: v.id, label: v.name }))} value={roleId} onChange={onRole} />
          <CastVoice roleId={roleId} />
          {rounds.length > 1 && round !== undefined && <Seg label="round" options={rounds.map((r) => ({ value: r.slateId, label: `round ${r.n}` }))} value={round.slateId} onChange={setShown} />}
          <span className={k.figures}>
            {round?.job !== undefined && <JobWord state={round.job.state} />}
            {round?.job !== undefined && isRunning(round) && round.job.total > 0 && <Tally value={round.job.done} of={round.job.total} label="steps" />}
            {round !== undefined && round.creditsUsed > 0 && <Tally value={round.creditsUsed} label="credits" />}
            {round !== undefined && round.unreadCalls > 0 && <Chip label="calls with no cost read" value={round.unreadCalls} tone="amber" casing="lower" />}
          </span>
          <span className={k.acts}>
            {last !== undefined && round === last && label !== undefined && <Ask key={`${roleId}/${last.slateId}/${last.job?.id ?? ""}`} armed={last.job !== undefined} label={label} price={(on) => price(last, on)} confirm={(v, on) => confirm(last, v, on)} rereads tone="cyan" />}
            <AskRound name={name} rounds={rounds.length} />
          </span>
        </div>
        {round !== undefined && <p className={k.brief}>{round.brief}</p>}
        {round?.job?.error !== undefined && <ErrorLine message={round.job.error} />}
        {read?.error !== undefined && <ErrorLine message={read.error} live />}
        {round !== undefined && board(round)}
        {casting !== undefined && round === undefined && <Empty label="no casting round yet" />}
      </div>
    </LevelSheet>
  );
}

const isRunning = (r: SlateRoundView): boolean => r.job?.state === "queued" || r.job?.state === "running";
