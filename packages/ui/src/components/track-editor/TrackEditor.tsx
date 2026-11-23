"use client";

// THE EDIT MODAL (spark audio-compose-unify WP3b) - what a track is, recorded, on every track list: its title, house
// genre (a known one or a new one, 1-40), release genre (the distributor's GENRES), style prompt (1000) and structure
// (5000), the two long fields counted, and the song's suno.com link (a clip's own is shown, never edited; Open takes
// it to a new tab). Save sends only what changed (./draft.ts) and answers null or the refusal,
// which is drawn verbatim. "Remake with these" saves first, then hands the track on (the caller navigates).
//
// A `dialog` on the layer stack: it claims the keyboard, a press outside does not discard a draft, Escape closes it,
// Tab is held inside, focus returns to the track the menu was opened on. The facts arrive read: the caller opens
// this once its read has answered, so the draft starts from the record and never from a blank.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import type { Genre } from "@gt/domain/release";
import { SUNO_URL, TRACK_LIMITS, type TrackFacts, type TrackFactsPatch } from "@gt/domain/track";

import { useLayer } from "../../layers/useLayer.ts";
import { Button } from "../button/Button.tsx";
import { cx } from "../cx.ts";
import { ErrorLine } from "../errorline/ErrorLine.tsx";
import { Field, Select, TextArea } from "../field/Field.tsx";
import { Tally } from "../tally/Tally.tsx";
import { draftOf, draftProblem, houseOptions, isEmptyPatch, NEW_GENRE, NO_GENRE, patchOf, type TrackDraft } from "./draft.ts";
import s from "./TrackEditor.module.css";

export type TrackEditorProps = {
  readonly facts: TrackFacts;
  /** The house genres in use (lib/sound/trackFacts.ts listHouseGenres, or the canvas's lanes). */
  readonly houseGenres: readonly string[];
  /** The distributor's genres (@gt/domain/release GENRES). */
  readonly releaseGenres: readonly Genre[];
  /** null: saved. A string: the refusal, verbatim. */
  readonly onSave: (patch: TrackFactsPatch) => Promise<string | null>;
  /** Hand the saved track to the studio; null when it went, else the refusal. */
  readonly onRemake?: () => Promise<string | null>;
  readonly onClose: () => void;
  /** A /kit specimen: drawn in flow, never on the stack. */
  readonly specimen?: boolean;
};

const TABBABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function holdTab(e: KeyboardEvent<HTMLElement>, panel: HTMLElement | null): void {
  if (e.key !== "Tab" || panel === null) return;
  const stops = [...panel.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el.tabIndex >= 0);
  const a = stops[0];
  const z = stops[stops.length - 1];
  if (a === undefined || z === undefined) return;
  const here = document.activeElement;
  if (e.shiftKey && (here === a || here === panel)) {
    e.preventDefault();
    z.focus();
  } else if (!e.shiftKey && here === z) {
    e.preventDefault();
    a.focus();
  }
}

function Counted({ name, value, max }: { readonly name: string; readonly value: string; readonly max: number }) {
  const n = value.trim().length;
  return (
    <span className={s.name}>
      {name}
      <span className={cx(s.count, n > max && s.over)}>
        <Tally value={n} of={max} label="characters" />
      </span>
    </span>
  );
}

export function TrackEditor({ facts, houseGenres, releaseGenres, onSave, onRemake, onClose, specimen = false }: TrackEditorProps) {
  const panel = useRef<HTMLDivElement | null>(null);
  const headId = useId();
  const [d, setD] = useState<TrackDraft>(() => draftOf(facts));
  const [busy, setBusy] = useState<"save" | "remake" | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  useLayer(!specimen, { kind: "dialog", panelRef: panel, onClose: () => onClose() });
  useEffect(() => {
    if (!specimen) panel.current?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
  }, [specimen]);

  const set = <K extends keyof TrackDraft>(k: K) => (v: TrackDraft[K]): void => setD((cur) => ({ ...cur, [k]: v }));
  const problem = draftProblem(d);

  const save = async (): Promise<boolean> => {
    if (problem !== null) {
      setRefusal(problem);
      return false;
    }
    const patch = patchOf(facts, d);
    if (isEmptyPatch(patch)) return true;
    const r = await onSave(patch);
    setRefusal(r);
    return r === null;
  };
  const press = async (which: "save" | "remake"): Promise<void> => {
    if (busy !== null) return;
    setBusy(which);
    try {
      if (!(await save())) return;
      if (which === "save" || onRemake === undefined) return onClose();
      const r = await onRemake();
      if (r !== null) setRefusal(r);
    } finally {
      setBusy(null);
    }
  };

  const link = d.sunoUrl.trim();
  const linkOk = SUNO_URL.test(link);
  const releaseOpts = [{ value: NO_GENRE, label: "no release genre" }, ...releaseGenres.map((g) => ({ value: g as string, label: g as string }))];
  return (
    <div className={cx(s.backdrop, specimen && s.inline)}>
      <div ref={panel} className={s.panel} role="dialog" aria-modal={specimen ? undefined : true} aria-labelledby={headId} data-role="track-editor" tabIndex={-1} onKeyDown={(e) => holdTab(e, panel.current)}>
        <h2 id={headId} className={s.head}>
          {facts.title}
        </h2>
        <label className={s.field}>
          <span className={s.name}>title</span>
          <Field label="title" value={d.title} onChange={set("title")} maxLength={TRACK_LIMITS.title} disabled={busy !== null} />
        </label>
        <div className={s.pair}>
          <div className={s.field}>
            <span className={s.name}>house genre</span>
            <Select label="house genre" options={houseOptions(houseGenres, facts.houseGenre)} value={d.house} onChange={set("house")} />
            {d.house === NEW_GENRE && <Field label="new house genre" value={d.freshHouse} onChange={set("freshHouse")} maxLength={TRACK_LIMITS.houseGenreMax} placeholder="synthwave" disabled={busy !== null} />}
          </div>
          <div className={s.field}>
            <span className={s.name}>release genre</span>
            <Select label="release genre" options={releaseOpts} value={d.release} onChange={set("release")} />
          </div>
        </div>
        <div className={s.field}>
          <span className={s.name}>suno</span>
          <div className={s.link}>
            <Field label="suno link" value={d.sunoUrl} onChange={set("sunoUrl")} maxLength={TRACK_LIMITS.sunoUrl} placeholder="https://suno.com/song/…" disabled={busy !== null || facts.sunoUrlFixed === true} />
            <Button label="Open" size="sm" glyphAfter="chevR" {...(linkOk ? { href: link } : {})} newTab disabled={!linkOk} />
          </div>
        </div>
        <div className={s.field}>
          <Counted name="style" value={d.style} max={TRACK_LIMITS.style} />
          <TextArea label="style" value={d.style} onChange={set("style")} maxLength={TRACK_LIMITS.style} rows={5} disabled={busy !== null} />
        </div>
        <div className={s.field}>
          <Counted name="structure" value={d.structure} max={TRACK_LIMITS.structure} />
          <TextArea label="structure" value={d.structure} onChange={set("structure")} maxLength={TRACK_LIMITS.structure} rows={16} disabled={busy !== null} />
        </div>
        {refusal !== null && <ErrorLine message={refusal} live />}
        <div className={s.acts}>
          <Button label="Save" tone="violet" solid pending={busy === "save"} disabled={busy === "remake"} onPress={() => void press("save")} />
          {onRemake !== undefined && <Button label="Remake with these" tone="cyan" pending={busy === "remake"} disabled={busy === "save"} onPress={() => void press("remake")} />}
          <span className={s.grow} />
          <Button label="Close" onPress={onClose} disabled={busy !== null} />
        </div>
      </div>
    </div>
  );
}
