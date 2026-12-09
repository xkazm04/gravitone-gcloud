"use client";

// THE CASTING PANEL (spark concept-casting-stages S4): a production's roles and, per role, one round of 5 faces and 5
// voices. Every act goes through the port and every refusal is the door's sentence, verbatim. A pick stays locked until
// its preview has played to its end; that moment is reported to the server as the preview's `heardAt`.
//
// A role with a slate hears that instead of five designed voices, on the casting board (./Slates.tsx, ./SlateSheet.tsx).

import dynamic from "next/dynamic";
import { useRef, useState, type ReactNode } from "react";

import type { Receipt as ReceiptValue, ReceiptMode } from "@gt/domain/produce";
import type { CastRound, CharacterCandidate, ProductionId, ProductionRole, VoiceCandidate } from "@gt/domain/production";
import { voicePickRefusal } from "@gt/domain/production.machine";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Plate } from "@gt/ui/components/desk/Plate.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { Receipt } from "@gt/ui/components/produce/Receipt.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { CastLaunchInput, ProductionEntry, ProductionsPort, ProductionsView } from "../_port/contract.ts";
import { JobLine, failedJob, inFlight } from "./castJobs.tsx";
import { RolesEditor, type Act } from "./RolesEditor.tsx";
import { SlateActs, SlateLine } from "./Slates.tsx";
import s from "./productions.module.css";

/** The casting board and its keys load when a role's slate is opened. */
const SlateSheet = dynamic(() => import("./SlateSheet.tsx").then((x) => x.SlateSheet), { ssr: false });

const CREDIT_WORDS: Readonly<Record<CastRound["creditsRead"], string>> = {
  "character-cost-header": "read from the character-cost header",
  "subscription-delta": "read from the subscription delta",
  unread: "not read: the API gave no figure",
};

function FaceTile({ c, picked, onPick, locked }: { readonly c: CharacterCandidate; readonly picked: boolean; readonly onPick: () => void; readonly locked: boolean }) {
  const pic = c.images[0];
  const state = c.origin === "new" ? (c.state ?? (pic === undefined ? "pending" : "ready")) : "ready";
  return (
    <div className={s.candidate} data-picked={picked} data-candidate={c.id} data-state={state}>
      {pic !== undefined ? <Plate src={pic} alt={`${c.card.name}: ${c.card.look}`} className={s.portrait} lazy /> : <div className={s.noPicture}>{state === "failed" ? "not drawn" : state === "refused" ? "refused" : "design rendering"}</div>}
      <strong className={s.name}>{c.card.name}</strong>
      <span className={s.meta}>{c.card.look}</span>
      {c.origin === "reused" ? (
        <>
          <Chip label="reused" tone="cyan" casing="lower" name="reused from the character library" />
          {c.match !== undefined && <span className={s.meta}>{c.match}</span>}
          <ul className={s.used}>
            {c.usedBefore.map((u) => (
              <li key={`${u.at}/${u.label}`}>{u.label}</li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <Chip label="new" tone="violet" casing="lower" name="new, designed for this round" />
          <span className={s.meta}>{c.card.personality}</span>
        </>
      )}
      {c.origin === "new" && c.error !== undefined && <span className={s.locked} data-refusal={state}>{c.error}</span>}
      <Button label={picked ? "Picked" : "Pick"} size="sm" tone={picked ? "emerald" : "neutral"} onPress={onPick} disabled={state !== "ready" || pic === undefined || locked} />
    </div>
  );
}

function VoiceTile({ v, picked, playing, onPlay, onPick, locked }: { readonly v: VoiceCandidate; readonly picked: boolean; readonly playing: boolean; readonly onPlay: () => void; readonly onPick: () => void; readonly locked: boolean }) {
  const refusal = voicePickRefusal(v);
  const heard = v.heardAt !== undefined;
  return (
    <div className={s.candidate} data-picked={picked} data-voice={v.id}>
      <strong className={s.name}>{v.label}</strong>
      <span className={s.meta}>{v.design}</span>
      {v.preview === undefined ? (
        <span className={s.locked}>no preview yet</span>
      ) : (
        <>
          <div className={s.row}>
            <Button label={playing ? "Stop" : heard ? "Replay" : "Play preview"} size="sm" tone="cyan" onPress={onPlay} />
            <span className={s.note}>{v.preview.lufs} LUFS</span>
          </div>
          {heard && <Chip label="heard" tone="emerald" dot casing="lower" />}
          <Button label={picked ? "Picked" : "Pick voice"} size="sm" tone={picked ? "emerald" : "neutral"} disabled={refusal !== undefined || locked} onPress={onPick} />
          {refusal !== undefined && <span className={s.locked}>{refusal}</span>}
        </>
      )}
    </div>
  );
}

const MODES = [{ value: "dry", label: "dry" }, { value: "live", label: "live" }];

/** What a slate's receipt sends to be spoken. Its lines' units are characters; a kept voice heard already has no line. */
const charactersOf = (r: ReceiptValue): number => r.lines.filter((l) => l.provider === "elevenlabs").reduce((n, l) => n + l.units, 0);

type Launching = { readonly receipt: ReceiptValue; readonly input: CastLaunchInput };

type RoundPanelProps = {
  readonly round: CastRound;
  readonly role: ProductionRole;
  readonly port: ProductionsPort;
  readonly act: Act;
  readonly id: ProductionId;
  readonly stage: string;
  readonly launchAsk: (i: CastLaunchInput) => void;
  /** The voice chosen for the lock: a tile's, or the board's. */
  readonly voice: string | undefined;
  readonly setVoice: (v: string) => void;
  /** The role's slates, drawn where its voices are. */
  readonly slates: ReactNode;
};

function RoundPanel({ round, role, port, act, id, stage, launchAsk, voice, setVoice, slates }: RoundPanelProps) {
  const [character, setCharacter] = useState<string | undefined>(round.picks.character);
  const [save, setSave] = useState(round.saveToLibrary === true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [playing, setPlaying] = useState<string | undefined>();
  const audio = useRef<HTMLAudioElement>(null);
  const cast = role.cast;
  const locked = cast !== undefined || stage !== "casting";
  const waiting = cast === undefined && round.createJob !== undefined && inFlight(round.createJob);
  const canLock = character !== undefined && voice !== undefined && !locked && !waiting && !busy;
  const missing = round.characters.filter((c) => c.origin === "new" && (c.state === "failed" || c.state === "refused")).length;

  const run = (f: () => Promise<ActionResult<ProductionsView>>): void => {
    setBusy(true);
    setError(undefined);
    void act(f).then((m) => {
      setBusy(false);
      setError(m);
    });
  };

  const play = (v: VoiceCandidate): void => {
    const el = audio.current;
    if (el === null || v.preview === undefined) return;
    if (playing === v.id) {
      el.pause();
      setPlaying(undefined);
      return;
    }
    el.src = v.preview.url;
    void el.play().then(() => setPlaying(v.id), (e: unknown) => setError(`the preview would not play: ${e instanceof Error ? e.message : String(e)}`));
  };

  const heard = (): void => {
    const v = playing;
    setPlaying(undefined);
    if (v === undefined) return;
    void act(() => port.heard({ id, roundId: round.id, voiceId: v, at: new Date().toISOString() })).then((m) => setError(m));
  };

  const lock = (): void => {
    if (character === undefined || voice === undefined) return;
    run(() => port.pick({ id, roundId: round.id, character, voice, saveToLibrary: save }));
  };

  return (
    <div className={s.round} data-round={round.id}>
      <audio ref={audio} onEnded={heard} preload="none" />
      <div className={s.row}>
        <span className={s.words}>{role.brief}</span>
      </div>
      <div className={s.row} data-credits={round.creditsRead}>
        <Chip label="credits used" value={round.creditsUsed} casing="lower" name={`${round.creditsUsed} ElevenLabs credits used by this round`} />
        <span className={s.meta}>{CREDIT_WORDS[round.creditsRead]}</span>
        {round.unreadCalls !== undefined && <span className={s.meta}>{round.unreadCalls} call{round.unreadCalls === 1 ? "" : "s"} not read</span>}
        {round.dry === true && <Chip label="dry stand-ins" ghost casing="lower" name="dry round: no vendor was called" />}
      </div>
      {role.auditionScript !== undefined && round.slateId === undefined && <span className={s.script}>audition: {role.auditionScript}</span>}
      {error !== undefined && <ErrorLine message={error} live />}
      {round.drawJob !== undefined && (inFlight(round.drawJob) || failedJob(round.drawJob)) && <JobLine label="new designs" job={round.drawJob} />}
      {missing > 0 && !locked && <Button label={`Draw ${missing} again`} size="sm" tone="cyan" onPress={() => launchAsk({ kind: "retry", id, roundId: round.id, mode: round.dry === true ? "dry" : "live" })} />}
      <CapsHeading text="5 characters" variant="section" level={4} />
      <div className={s.five}>
        {round.characters.map((c) => (
          <FaceTile key={c.id} c={c} picked={character === c.id} locked={locked} onPick={() => setCharacter(c.id)} />
        ))}
      </div>
      <CapsHeading text={round.slateId === undefined ? "5 voices" : "voices"} variant="section" level={4} />
      {slates}
      {round.voiceJob !== undefined && (inFlight(round.voiceJob) || failedJob(round.voiceJob)) && (
        <div className={s.row}>
          <JobLine label={round.slateId === undefined ? "voice design" : "recording the slate"} job={round.voiceJob} />
          {failedJob(round.voiceJob) && !locked && <Button label="Retry voices" size="sm" tone="cyan" disabled={busy} onPress={() => run(() => port.retryVoices({ id, roundId: round.id }))} />}
        </div>
      )}
      {round.slateId === undefined && (
        <div className={s.five}>
          {round.voices.map((v) => (
            <VoiceTile key={v.id} v={v} picked={voice === v.id} playing={playing === v.id} locked={locked} onPlay={() => play(v)} onPick={() => setVoice(v.id)} />
          ))}
        </div>
      )}
      <div className={s.row}>
        <Toggle label="save this character to the library" on={save} onToggle={setSave} />
        <Button label={busy ? "Locking" : cast !== undefined ? "Cast locked" : waiting ? "Creating the voice" : "Lock this cast"} size="sm" tone="emerald" disabled={!canLock} onPress={lock} />
        {!locked && (character === undefined || voice === undefined) && <span className={s.note}>pick one character and one voice</span>}
        {cast !== undefined && <Button label="Re-cast" size="sm" tone="rose" disabled={busy} onPress={() => run(() => port.recast({ id, roleId: role.id }))} />}
      </div>
      {round.createJob !== undefined && failedJob(round.createJob) && cast === undefined && (
        <div className={s.row}>
          <JobLine label="creating the voice" job={round.createJob} />
          <Button label="Retry the voice" size="sm" tone="cyan" disabled={busy} onPress={() => run(() => port.retryCreate({ id, roundId: round.id }))} />
        </div>
      )}
      {cast !== undefined && (
        <div className={s.row} data-cast={cast.characterId}>
          <Chip label="cast" value={cast.voiceId} tone="emerald" casing="lower" name={`voice ${cast.voiceId}`} />
          {cast.dry === true && <Chip label="dry" ghost casing="lower" name="a dry round: this cast cannot go to audio" />}
        </div>
      )}
    </div>
  );
}

export function CastingPanel({ entry, port, act, onView }: { readonly entry: ProductionEntry; readonly port: ProductionsPort; readonly act: Act; readonly onView: (v: ProductionsView) => void }) {
  const p = entry.production;
  const id = p.id as ProductionId;
  const stage = p.stage;
  const [current, setCurrent] = useState<string | undefined>(p.roles[0]?.id);
  const [mode, setMode] = useState<ReceiptMode>("dry");
  const [launching, setLaunching] = useState<Launching | undefined>();
  const [voices, setVoices] = useState<Readonly<Record<string, string>>>({});
  const [board, setBoard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  if (stage !== "casting" && stage !== "audio" && stage !== "cutting" && stage !== "done" && p.roles.length === 0) return null;

  const role = p.roles.find((r) => r.id === current) ?? p.roles[0];
  const round = role === undefined ? undefined : [...entry.rounds].filter((r) => r.roleId === role.id).at(-1);
  const editable = stage === "casting";
  const allCast = p.roles.length > 0 && p.roles.every((r) => r.cast !== undefined);
  const dryCast = p.roles.some((r) => r.cast?.dry === true);

  const slates = (role === undefined ? undefined : entry.slates[role.id]) ?? [];
  const last = slates.at(-1);
  const unheard = last !== undefined && last.job === undefined;
  // A choice from a slate the round no longer hears is no choice.
  const said = round === undefined ? undefined : (voices[round.id] ?? round.picks.voice);
  const chosen = round?.voices.find((v) => v.id === said);
  const choose = (v: string): void => {
    if (round !== undefined) setVoices((was) => ({ ...was, [round.id]: v }));
  };

  const launchAsk = (input: CastLaunchInput): void => {
    // A slate is recorded as its round was opened, dry or live.
    const next: CastLaunchInput = input.kind === "slate-voices" ? input : { ...input, mode };
    setBusy(true);
    setError(undefined);
    void port.castLaunch(next).then((r) => {
      setBusy(false);
      if (!r.ok) {
        setError(r.error.error);
        return;
      }
      onView(r.value.view);
      if (r.value.launch.kind === "launched") setLaunching(undefined);
      else setLaunching({ receipt: r.value.launch.receipt, input: next });
    });
  };

  const confirm = (): void => {
    if (launching === undefined) return;
    launchAsk({ ...launching.input, token: launching.receipt.token });
  };

  const advance = (): void => {
    setBusy(true);
    setError(undefined);
    void act(() => port.move({ id, to: "audio" })).then((m) => {
      setBusy(false);
      setError(m);
    });
  };

  const asked = launching?.input.kind;
  // Characters, never a ceiling in dollars: the launch takes none, and the plan bills credits.
  const receipt = launching !== undefined && (
    <div className={s.receipt} data-role="cast-receipt">
      {(asked === "slate-voices" || (asked === "round" && unheard)) && <Tally value={charactersOf(launching.receipt)} label="characters" />}
      <Receipt receipt={launching.receipt} onConfirm={confirm} busy={busy} nowMs={Date.parse(launching.receipt.readAt)} />
      <Button label="Back" size="sm" disabled={busy} onPress={() => setLaunching(undefined)} />
    </div>
  );
  const modeSeg = <Seg label="mode" options={MODES} value={mode} onChange={(m) => setMode(m as ReceiptMode)} />;
  const slateActs = role !== undefined && editable && role.cast === undefined && (
    <SlateActs
      slates={slates}
      round={round}
      job={entry.castJobs[`slate:${role.id}`]}
      busy={busy || launching !== undefined}
      mode={board && modeSeg}
      onWrite={() => launchAsk({ kind: "slate", id, roleId: role.id, mode })}
      onRecord={() => launchAsk({ kind: "slate-voices", id, roleId: role.id, mode: round?.dry === true ? "dry" : "live" })}
    />
  );
  const slateBlock = (
    <>
      <SlateLine slates={slates} chosen={round?.slateId === undefined ? undefined : chosen?.label} onOpen={() => setBoard(true)} />
      {!board && slateActs !== false && <div className={s.row}>{slateActs}</div>}
    </>
  );

  return (
    <div className={s.block} data-casting={stage}>
      <CapsHeading text="casting" variant="section" tally={{ value: p.roles.filter((r) => r.cast !== undefined).length, label: `of ${p.roles.length} cast` }} />
      {editable && <RolesEditor key={p.roles.map((r) => `${r.id}:${r.name}:${r.auditionScript?.length ?? 0}:${r.cast === undefined ? 0 : 1}`).join("|")} entry={entry} id={id} port={port} act={act} launchAsk={launchAsk} />}
      {error !== undefined && <ErrorLine message={error} live />}
      {editable && (
        <div className={s.row}>
          {modeSeg}
          <span className={s.note}>dry draws stand-ins and calls no vendor</span>
        </div>
      )}
      {!board && receipt}
      {p.roles.length > 1 && (
        <Seg label="role" options={p.roles.map((r) => ({ value: r.id, label: `${r.name}${r.cast === undefined ? "" : " (cast)"}` }))} value={role?.id ?? ""} onChange={setCurrent} />
      )}
      {role !== undefined &&
        (round === undefined ? (
          <div className={s.block} data-round="none">
            <span className={s.words}>{role.brief}</span>
            {role.auditionScript === undefined && !unheard && editable && <span className={s.note}>this role needs a slate or an audition line before a round can open</span>}
            <Empty label="no casting round yet" />
            {slateBlock}
            {editable && role.cast === undefined && <Button label={busy ? "Reading receipt" : "Open round"} size="sm" tone="cyan" disabled={busy || launching !== undefined || (role.auditionScript === undefined && !unheard)} onPress={() => launchAsk({ kind: "round", id, roleId: role.id, mode })} />}
          </div>
        ) : (
          <RoundPanel key={round.id} round={round} role={role} port={port} act={act} id={id} stage={stage} launchAsk={launchAsk} voice={chosen?.id} setVoice={choose} slates={slateBlock} />
        ))}
      {role !== undefined && round !== undefined && editable && role.cast === undefined && <Button label="New round for this role" size="sm" disabled={busy || launching !== undefined || inFlight(round.drawJob) || inFlight(round.voiceJob)} onPress={() => launchAsk({ kind: "round", id, roleId: role.id, mode })} />}
      {board && role !== undefined && (
        <SlateSheet
          id={id}
          title={p.title}
          role={role}
          slates={slates}
          round={round}
          voice={chosen?.id}
          onVoice={choose}
          locked={!editable || role.cast !== undefined}
          port={port}
          act={act}
          acts={slateActs}
          receipt={
            <>
              {error !== undefined && <ErrorLine message={error} live />}
              {receipt}
            </>
          }
          onClose={() => setBoard(false)}
        />
      )}
      {stage === "casting" && p.roles.length > 0 && (
        <div className={s.row}>
          <Button label="All roles cast: move to audio" size="sm" tone="emerald" disabled={busy || !allCast || dryCast} onPress={advance} />
          {!allCast && <span className={s.note}>every role needs a character and a voice</span>}
          {allCast && dryCast && <span className={s.note}>a dry cast cannot go to audio</span>}
        </div>
      )}
    </div>
  );
}
