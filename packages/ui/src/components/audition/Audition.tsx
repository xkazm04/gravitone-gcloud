"use client";

// ONE CASTING ROUND, TO BE JUDGED BY EAR (spark game-engine WP-V2): the voices are the rows and the lines they all read
// are the columns, because the owner compares one line across voices far more than one voice across lines (the
// registry's listening-board: group by line, not by candidate). ↓ is the next voice on the same line and it sounds at
// once; a verdict is one key; what a voice tries, and why, stands at the head of its row.
//
// A designed voice has no clip per line, so it gets no cell per line: each of its previews is one bar under all the
// columns. A candidate that failed or still waits says so in its row and the keys step over it.
//
// It fetches nothing and knows no store: a game and a production hand it the same round and their own three acts. An
// act answers with the sentence it was refused with. A mark shows at once and is taken back if it was refused.
import { useMemo, useRef, useState } from "react";

import { voicePickRefusal } from "@gt/domain/production.machine";
import type { SlateMark, SlateRoundView } from "@gt/domain/voiceSlate";

import { AUDITION } from "../../keymap/auditionBindings.ts";
import { useKeys } from "../../keymap/dispatch.ts";
import { ErrorLine } from "../errorline/ErrorLine.tsx";
import { Keycaps } from "../keycaps/Keycaps.tsx";
import { AuditionHead } from "./AuditionHead.tsx";
import { AuditionRow, type RowActs } from "./AuditionRow.tsx";
import { byLine, byVoice, pressed, primed, rowsOf, runNext, runStart, startOf, stopAt, worded, type Run, type Spot } from "./board.ts";
import type { Sound } from "./deck.ts";
import { useDeck } from "./useDeck.ts";
import s from "./Audition.module.css";

/** The sentence an act was refused with, or nothing when it was done. */
export type AuditionAct<T> = (x: T) => Promise<string | undefined>;

export type AuditionProps = {
  /** Who is being cast, for the board's name. */
  readonly who: string;
  readonly round: SlateRoundView;
  /** The round's voice that stands for the part: the cast one, or a production's choice before its lock. */
  readonly cast?: { readonly voiceId: string; readonly word: "cast" | "picked" } | undefined;
  /** A designed voice being made after its pick, or why it was not. */
  readonly making?: { readonly voiceId: string; readonly state: "running" | "failed"; readonly error?: string } | undefined;
  /** The voices heard before this visit. */
  readonly heard?: readonly string[];
  /** A clip of this voice has played to its end for the first time here. */
  readonly onHeard?: (voiceId: string) => void;
  /** Absent: this round is only listened to. */
  readonly onMark?: AuditionAct<SlateMark> | undefined;
  readonly onPick?: AuditionAct<string> | undefined;
  /** Off for a specimen: the page's keys stay the page's. */
  readonly keys?: boolean;
  /** Where a sound comes from; the browser's own unless a test or a specimen gives another. */
  readonly make?: () => Sound;
};

const NONE: readonly string[] = [];

export function Audition({ who, round, cast, making, heard = NONE, onHeard, onMark, onPick, keys = true, make }: AuditionProps) {
  const rows = useMemo(() => rowsOf(round), [round]);
  const lines = round.lines.length;
  const [spot, setSpot] = useState<Spot | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [said, setSaid] = useState<Readonly<Record<string, SlateMark>>>({});
  const [draft, setDraft] = useState<{ readonly voiceId: string; readonly text: string } | null>(null);
  /** What played to its end on this visit, voices and clips. */
  const [now, setNow] = useState<ReadonlySet<string>>(new Set());
  const [picking, setPicking] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ readonly voiceId: string; readonly words: string } | null>(null);
  const cells = useRef(new Map<string, HTMLElement>());

  const at = (spot !== null && stopAt(rows, spot) !== undefined ? spot : startOf(rows)) ?? null;
  const wanted = useMemo(() => (at === null ? [] : primed(rows, at, lines)), [rows, at, lines]);
  const deck = useDeck(
    wanted,
    {
      ended: (stop) => {
        if (!heard.includes(stop.voiceId) && !now.has(stop.voiceId)) onHeard?.(stop.voiceId);
        setNow((was) => new Set(was).add(stop.voiceId).add(stop.key));
        const next = run === null || at === null ? undefined : runNext(rows, at, run, lines);
        if (next === undefined) setRun(null);
        else sound(next);
      },
      clock: (key, share) => cells.current.get(key)?.style.setProperty("--played", String(share)),
    },
    make,
  );
  const wasHeard = (id: string): boolean => heard.includes(id) || now.has(id);
  const markOf = (id: string): SlateMark | undefined => said[id] ?? rows.find((r) => r.voice.id === id)?.voice.mark;

  /** Go there and play it. Focus goes along, so a screen reader names the voice and Space is the cell's own. */
  function sound(to: Spot): void {
    const stop = stopAt(rows, to);
    if (stop === undefined) return;
    deck.play(stop);
    setSpot(to);
    const cell = cells.current.get(stop.key);
    cell?.style.setProperty("--played", "0");
    cell?.focus();
  }
  const go = (to: Spot): void => {
    setRun(null);
    sound(to);
  };
  /** An arrow with nowhere to go (a preview has no second line) leaves what is sounding alone. */
  const step = (to: Spot): void => {
    if (to !== at) go(to);
  };
  const toggle = (to: Spot): void => {
    if (stopAt(rows, to)?.key !== deck.key || deck.state === "idle") return go(to);
    setRun(null);
    deck.stop();
  };
  const along = (which: Run, from: Spot): void => {
    if (run === which && deck.state !== "idle") {
      setRun(null);
      return deck.stop();
    }
    setRun(which);
    sound(runStart(rows, from, which));
  };

  const mark = async (m: SlateMark): Promise<void> => {
    if (onMark === undefined) return;
    setRefused(null);
    setSaid((was) => ({ ...was, [m.voiceId]: m }));
    const words = await onMark(m);
    if (words === undefined) return;
    setRefused({ voiceId: m.voiceId, words });
    setSaid((was) => (was[m.voiceId] === m ? Object.fromEntries(Object.entries(was).filter(([id]) => id !== m.voiceId)) : was));
  };
  const pick = async (voiceId: string): Promise<void> => {
    if (onPick === undefined || picking !== null) return;
    const unheard = wasHeard(voiceId) ? undefined : voicePickRefusal({});
    if (unheard !== undefined) return setRefused({ voiceId, words: unheard });
    setRefused(null);
    setPicking(voiceId);
    const words = await onPick(voiceId);
    setPicking(null);
    if (words !== undefined) setRefused({ voiceId, words });
  };
  const refocus = (): void => {
    const stop = at === null ? undefined : stopAt(rows, at);
    if (stop !== undefined) cells.current.get(stop.key)?.focus();
  };
  const closeWords = (save: boolean): void => {
    if (draft === null) return;
    const was = markOf(draft.voiceId);
    setDraft(null);
    if (save && draft.text.trim() !== (was?.words ?? "")) void mark(worded(draft.voiceId, was, draft.text));
    refocus();
  };

  const onRow: RowActs = {
    cell: (key, el) => {
      if (el === null) cells.current.delete(key);
      else cells.current.set(key, el);
    },
    toggle,
    along: (voiceId) => along("voice", { voiceId, line: at?.line ?? 0 }),
    ...(onMark === undefined
      ? {}
      : {
          verdict: (id, v) => void mark(pressed(id, markOf(id), v)),
          write: (id) => setDraft({ voiceId: id, text: markOf(id)?.words ?? "" }),
          type: (text) => setDraft((d) => (d === null ? d : { ...d, text })),
          saveWords: () => closeWords(true),
        }),
    ...(onPick === undefined ? {} : { pick: (id) => void pick(id) }),
  };

  const facts = [...(onMark === undefined ? [] : ["judge"]), ...(onPick === undefined ? [] : ["pick"])];
  // With nothing to hear yet a key is declined, and stays the browser's.
  const here = (fn: (x: Spot) => void): void | false => (at === null ? false : fn(at));
  useKeys(
    AUDITION,
    {
      voice: ({ index }) => (at === null ? false : step(byVoice(rows, at, index === 0 ? -1 : 1))),
      line: ({ index }) => (at === null ? false : step(byLine(rows, at, index === 0 ? -1 : 1, lines))),
      play: () => here(toggle),
      "run-line": () => here((x) => along("line", x)),
      "run-voice": () => here((x) => along("voice", x)),
      keep: () => here((x) => onRow.verdict?.(x.voiceId, "keep")),
      no: () => here((x) => onRow.verdict?.(x.voiceId, "no")),
      words: () => here((x) => onRow.write?.(x.voiceId)),
      pick: () => here((x) => onRow.pick?.(x.voiceId)),
      "words-save": () => closeWords(true),
      "words-drop": () => closeWords(false),
    },
    { enabled: keys, facts },
  );

  return (
    <div className={s.board} data-component="Audition" data-dry={round.job?.dry === true ? "" : undefined}>
      <div className={s.scroll}>
        <table className={s.table} aria-label={`casting ${who}, round ${round.n}`}>
          <AuditionHead round={round} line={at?.line ?? null} running={run === "line" && deck.state !== "idle"} canRun={at !== null} onRun={(line) => at !== null && along("line", { ...at, line })} />
          {round.candidates.map((c) => (
            <tbody key={c.id} className={s.group} data-state={c.state}>
              {rows
                .filter((r) => r.candidate === c)
                .map((r, i) => (
                  <AuditionRow
                    key={r.voice.id}
                    row={r}
                    first={i === 0}
                    round={round}
                    at={at}
                    sounding={{ key: deck.key, state: deck.state }}
                    seconds={deck.seconds}
                    mark={markOf(r.voice.id)}
                    heard={wasHeard(r.voice.id)}
                    played={now}
                    cast={cast?.voiceId === r.voice.id ? cast.word : undefined}
                    making={picking === r.voice.id ? { state: "running" } : making?.voiceId === r.voice.id ? making : undefined}
                    draft={draft?.voiceId === r.voice.id ? draft.text : undefined}
                    refused={refused?.voiceId === r.voice.id ? refused.words : undefined}
                    on={onRow}
                  />
                ))}
            </tbody>
          ))}
        </table>
      </div>
      <div className={s.foot}>
        {deck.failed !== null && <ErrorLine message={deck.failed} live />}
        {at !== null && <Keycaps mode={AUDITION} label="casting keys" facts={new Set(facts)} />}
      </div>
    </div>
  );
}
