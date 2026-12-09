"use client";

// ONE VOICE OF A ROUND: at its head what it is and what it tries, then its clips, then the owner's word on it. A
// design's previews share one head and have a row each, for each is its own voice and is marked and picked alone.
import type { SlateMark, SlateRoundView, SlateVerdict } from "@gt/domain/voiceSlate";

import { AUDITION, AUDITION_WORDS } from "../../keymap/auditionBindings.ts";
import { PlayMark } from "../audio/AudioPreview.tsx";
import { fmtDur } from "../audio/audio.ts";
import type { EarState } from "../audio/useEar.ts";
import { Button } from "../button/Button.tsx";
import { Chip } from "../chip/Chip.tsx";
import { ErrorLine } from "../errorline/ErrorLine.tsx";
import { Field } from "../field/Field.tsx";
import { Keycap } from "../keycaps/Keycaps.tsx";
import { count } from "../tally/count.ts";
import { stopAt, type Spot, type VoiceRow } from "./board.ts";
import s from "./Audition.module.css";

/** Marks and the pick are absent on a round that is only listened to. */
export type RowActs = {
  readonly cell: (key: string, el: HTMLElement | null) => void;
  readonly toggle: (at: Spot) => void;
  readonly along: (voiceId: string) => void;
  readonly verdict?: (voiceId: string, v: SlateVerdict) => void;
  readonly write?: (voiceId: string) => void;
  readonly type?: (text: string) => void;
  readonly saveWords?: () => void;
  readonly pick?: (voiceId: string) => void;
};

export type AuditionRowProps = {
  readonly row: VoiceRow;
  /** The first row of its candidate, which carries the head. */
  readonly first: boolean;
  readonly round: SlateRoundView;
  readonly at: Spot | null;
  readonly sounding: { readonly key: string | null; readonly state: EarState };
  readonly seconds: Readonly<Record<string, number>>;
  readonly mark: SlateMark | undefined;
  readonly heard: boolean;
  /** The clips played to their end on this visit, by key. */
  readonly played: ReadonlySet<string>;
  readonly cast: "cast" | "picked" | undefined;
  readonly making: { readonly state: "running" | "failed"; readonly error?: string } | undefined;
  readonly draft: string | undefined;
  readonly refused: string | undefined;
  readonly on: RowActs;
};

const VERDICTS: readonly SlateVerdict[] = ["keep", "no"];

/** What the voice is, on this row: the candidate, or one preview of its design. */
const nameOf = ({ candidate, preview }: VoiceRow): string => (preview === undefined ? candidate.name : `${candidate.name}, preview ${preview}`);

function Head({ row, rows, round, on }: { readonly row: VoiceRow; readonly rows: number; readonly round: SlateRoundView; readonly on: RowActs }) {
  const c = row.candidate;
  return (
    <th scope={rows > 1 ? "rowgroup" : "row"} rowSpan={rows} className={s.head}>
      <span className={s.name}>
        {c.name.replace(/^Designed: .*/, "Designed")}
        <Chip label={c.axis} tone="cyan" casing="lower" />
        {c.keptFrom !== undefined && <Chip label={`kept from ${c.keptFrom}`} tone="emerald" casing="lower" />}
        {c.source === "library" && c.state === "ready" && round.lines.length > 1 && (
          <button type="button" className={s.run} aria-label={`play every line of ${c.name}`} onClick={() => on.along(row.voice.id)}>
            <PlayMark on={false} className={s.mark} />
            all
          </button>
        )}
      </span>
      <span className={s.why}>{c.why}</span>
      {c.about !== undefined && <span className={s.about}>{c.about}</span>}
    </th>
  );
}

function Cell({ row, line, at, sounding, seconds, played, label, span, on }: Pick<AuditionRowProps, "row" | "at" | "sounding" | "seconds" | "played" | "on"> & { readonly line: number; readonly label: string; readonly span?: number }) {
  const here: Spot = { voiceId: row.voice.id, line };
  const stop = stopAt([row], here);
  if (stop === undefined) return <td className={s.cell} colSpan={span} />;
  const state = stop.key === sounding.key ? sounding.state : "idle";
  const now = at !== null && at.voiceId === here.voiceId && (span !== undefined || at.line === line);
  const n = seconds[stop.key];
  const heard = played.has(stop.key);
  return (
    <td className={s.cell} colSpan={span}>
      <button
        type="button"
        ref={(el) => on.cell(stop.key, el)}
        className={s.clip}
        data-state={state}
        data-now={now ? "" : undefined}
        data-heard={heard ? "" : undefined}
        aria-current={now ? "true" : undefined}
        aria-label={`${state === "idle" ? "play" : "stop"} ${nameOf(row)}, ${label}${heard ? ", heard" : ""}`}
        onClick={() => on.toggle(here)}
      >
        <PlayMark on={state === "playing"} className={s.mark} />
        {row.preview !== undefined && (
          <span className={s.all}>
            {row.preview} · {label}
          </span>
        )}
        <span className={s.bar} aria-hidden="true" />
        <span className={s.secs}>{n === undefined ? "" : fmtDur(n)}</span>
      </button>
    </td>
  );
}

function Verdict({ row, at, mark, heard, cast, making, draft, refused, on }: Pick<AuditionRowProps, "row" | "at" | "mark" | "heard" | "cast" | "making" | "draft" | "refused" | "on">) {
  const id = row.voice.id;
  const name = nameOf(row);
  const now = at?.voiceId === id;
  return (
    <td className={s.verdict}>
      <span className={s.acts}>
        {VERDICTS.map((v) => {
          const set = mark?.verdict === v;
          const act = on.verdict;
          if (act === undefined) return set ? <Chip key={v} label={v} tone={v === "keep" ? "emerald" : "rose"} casing="lower" /> : null;
          return (
            <button key={v} type="button" className={s.say} data-say={v} aria-pressed={set} aria-label={`${v}, ${name}`} onClick={() => act(id, v)}>
              {v}
              {now && <Keycap mode={AUDITION} verb={v} size="sm" />}
            </button>
          );
        })}
        {cast !== undefined && <Chip label={cast} tone="emerald" dot casing="lower" />}
        {cast === undefined && on.pick !== undefined && (
          <button type="button" className={s.say} data-say="pick" aria-busy={making?.state === "running" ? true : undefined} aria-disabled={heard ? undefined : true} aria-label={`pick ${name}`} onClick={() => making?.state !== "running" && on.pick?.(id)}>
            {making?.state === "running" ? "making" : "pick"}
            {now && <Keycap mode={AUDITION} verb="pick" size="sm" />}
          </button>
        )}
      </span>
      {draft !== undefined && (
        <span className={s.draft}>
          <Field label={`words on ${name}`} value={draft} onChange={(x) => on.type?.(x)} keyfield={AUDITION_WORDS} maxLength={500} autoFocus autoComplete="off" />
          <Button label="Save" size="sm" shortcut={{ mode: AUDITION, verb: "words-save" }} {...(on.saveWords === undefined ? {} : { onPress: on.saveWords })} />
        </span>
      )}
      {draft === undefined && on.write !== undefined && (
        <button type="button" className={s.note} data-empty={mark?.words === undefined ? "" : undefined} aria-label={mark?.words === undefined ? `write words on ${name}` : `change the words on ${name}: ${mark.words}`} onClick={() => on.write?.(id)}>
          {mark?.words ?? "words"}
          {now && <Keycap mode={AUDITION} verb="words" size="sm" />}
        </button>
      )}
      {on.write === undefined && mark?.words !== undefined && <span className={s.note}>{mark.words}</span>}
      {(refused ?? making?.error) !== undefined && (
        <span className={s.why}>
          <ErrorLine message={refused ?? making?.error ?? ""} live={refused !== undefined} />
        </span>
      )}
    </td>
  );
}

export function AuditionRow(p: AuditionRowProps) {
  const { row, first, round, at, mark } = p;
  const c = row.candidate;
  const lines = round.lines.length;
  if (c.state !== "ready") {
    // Nothing to hear yet, or ever: one row for the candidate, whatever it would have put up.
    if (!first) return null;
    const buys = round.bill.candidates.find((b) => b.id === c.id)?.characters ?? 0;
    return (
      <tr className={s.row}>
        <Head row={row} rows={1} round={round} on={p.on} />
        <td colSpan={lines + 1} className={s.cell}>
          {c.state === "failed" ? (
            <ErrorLine message={c.error ?? "failed"} />
          ) : (
            <span className={s.still}>{`waiting · ${count(buys)} characters${c.source === "designed" ? " · 3 previews" : ""}`}</span>
          )}
        </td>
      </tr>
    );
  }
  return (
    <tr className={s.row} data-verdict={mark?.verdict} data-cast={p.cast === undefined ? undefined : ""} data-now={at?.voiceId === row.voice.id ? "" : undefined}>
      {first && <Head row={row} rows={c.voices.length} round={round} on={p.on} />}
      {row.preview !== undefined ? <Cell {...p} line={at?.line ?? 0} label={`all ${lines} lines in one`} span={lines} /> : round.lines.map((l, i) => <Cell key={l.register} {...p} line={i} label={l.register} />)}
      <Verdict {...p} />
    </tr>
  );
}
