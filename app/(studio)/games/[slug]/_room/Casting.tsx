"use client";

// THE VOICES DEPARTMENT IS CASTING (spark game-engine WP-V2). Per speaker, the narrator like any role: the voice it has -
// its name, the engine it was chosen on, whether it is a dry round's stand-in - and its newest round in figures. The
// round itself is judged on the board (./CastingSheet.tsx), which needs the width of the room. Over the whole game:
// "record uncovered", one receipt for every line with no take whose speaker has a voice.
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { NARRATOR, type Game } from "@gt/domain/game";
import type { VoiceFacts } from "@gt/domain/voiceCast";

import type { CastLine } from "../../../../../lib/games/castRead.ts";
import { GameAskButton } from "./Ask.tsx";
import { AskRound } from "./AskRound.tsx";
import { JobWord } from "./JobMark.tsx";
import { isOpenRound, PreviewRound } from "./PreviewRound.tsx";
import { useLive, useRoom } from "./RoomContext.tsx";
import k from "./ask.module.css";

// The board, its player and its keys load when a casting is opened; the room's first load carries none of it.
const CastingSheet = dynamic(() => import("./CastingSheet.tsx").then((x) => x.CastingSheet), { ssr: false });

type Held = { readonly voiceId?: string; readonly voice?: VoiceFacts; readonly voiceDry?: boolean };
export const heldBy = (g: Game, roleId: string): Held | undefined => (roleId === NARRATOR ? g.narrator : g.roles.find((r) => r.id === roleId));
/** A speaker as the agent is asked about it. */
export const speakerName = (g: Game, roleId: string): string => (roleId === NARRATOR ? "the narrator" : (g.roles.find((r) => r.id === roleId)?.name ?? roleId));

/** The voice a speaker has now. With no facts it was cast before they were kept, on eleven_v3 (@gt/domain/voiceCast). */
export function CastVoice({ roleId }: { readonly roleId: string }) {
  const { m } = useRoom();
  const h = heldBy(m.view.game, roleId);
  if (h?.voiceId === undefined) return <span className={k.figures}>{roleId === NARRATOR ? <Chip label="catalog voice" casing="lower" /> : <Chip label="not cast" tone="amber" casing="lower" />}</span>;
  return (
    <span className={k.figures} data-role="cast-voice">
      <b className={k.voiceName}>{h.voice?.name ?? h.voiceId}</b>
      <Chip label={h.voice?.model ?? "eleven_v3"} casing="lower" />
      {h.voice !== undefined && <Chip label={h.voice.source} casing="lower" />}
      <Chip label={h.voiceDry === true ? "dry stand-in" : "cast"} tone={h.voiceDry === true ? "amber" : "emerald"} casing="lower" />
    </span>
  );
}

function RoundLine({ c }: { readonly c: CastLine }) {
  return (
    <>
      <span className={k.figures}>
        <Tally value={c.ready} of={c.voices} label="voices ready" />
        {c.failed > 0 && <Chip label="failed" value={c.failed} tone="rose" casing="lower" />}
        {c.kept > 0 && <Chip label="kept" value={c.kept} tone="emerald" casing="lower" />}
        {c.job === undefined ? <Chip label="not recorded" value={`${c.characters} characters`} tone="amber" casing="lower" /> : <JobWord state={c.job.state} />}
        {c.job?.dry === true && <Chip label="dry" tone="amber" ghost casing="lower" />}
      </span>
      {c.job?.error !== undefined && <ErrorLine message={c.job.error} />}
      {c.making?.error !== undefined && <ErrorLine message={c.making.error} />}
    </>
  );
}

/** One speaker's casting in the inspector, and the board it opens. */
export function Casting({ roleId }: { readonly roleId: string }) {
  const { m } = useRoom();
  const live = useLive();
  const [open, setOpen] = useState<string | null>(null);
  const here = useRef<HTMLDivElement | null>(null);
  // The speaker pressed may be the last in view: its casting opens under it, so it is brought up.
  useEffect(() => {
    here.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const g = m.view.game;
  const name = speakerName(g, roleId);
  const line = live.casting[roleId];
  const five = live.rounds[roleId];
  return (
    <div ref={here} className={k.cast} data-role="casting">
      <CastVoice roleId={roleId} />
      {line !== undefined && <RoundLine c={line} />}
      <span className={k.acts}>
        {line !== undefined && <Button label={`Round ${line.n}`} size="sm" tone="cyan" onPress={() => setOpen(roleId)} />}
        <AskRound name={name} rounds={line?.n ?? 0} />
      </span>
      {isOpenRound(five) && <PreviewRound key={five.jobId} round={five} name={name} />}
      {open !== null && <CastingSheet roleId={open} onRole={setOpen} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Every line with no take whose role has a cast voice, as one receipt. */
export function RecordUncovered() {
  const { m, acts } = useRoom();
  return <GameAskButton label="record uncovered" ask={() => acts.askUncovered({ slug: m.view.game.slug })} />;
}
