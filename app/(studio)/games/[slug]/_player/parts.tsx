"use client";

// THE PLAYER'S SHARED PARTS (spark games S2 WP6b, moved under the player in S3 P0; the analytic half of the S2 play-
// through), mounted by the service hatch (./ServicePanel.tsx) and the screen (./Player.tsx): a screen's lines in order
// (a take plays where one is here; otherwise the line reads as text), the ending banner, the path walked as pictures
// (each a step to go back to), and the flag state on the screen in hand - editable, the owner's what-if, so a gate can
// be tried from both sides without replaying the road to it.
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";
import { Field, Select } from "@gt/ui/components/field/Field.tsx";

import type { Ending, Flag, FlagValue } from "@gt/domain/game";
import type { FlagState, Walk } from "@gt/domain/gamePlay";

import type { PlayLine, PlayScreen } from "./playView.ts";
import p from "./parts.module.css";

export function Lines({ lines, playing, onPlay, unheard }: { readonly lines: readonly PlayLine[]; readonly playing: string | null; readonly onPlay: (id: string) => void; readonly unheard: ReadonlySet<string> }) {
  if (lines.length === 0) return null;
  return (
    <ol className={p.lines}>
      {lines.map((l, i) => {
        const take = l.take !== undefined && !unheard.has(l.id);
        return (
          <li key={l.id} className={p.line} data-narrator={l.narrator ? "" : undefined} data-playing={playing === l.id ? "" : undefined} style={{ ["--i" as string]: i }}>
            <span className={p.speaker}>
              {l.speaker}
              {l.direction !== undefined && <span className={p.direction}>{l.direction}</span>}
            </span>
            <span className={p.words}>{l.text}</span>
            {take ? (
              <button type="button" className={p.playLine} onClick={() => onPlay(l.id)} aria-label={`${playing === l.id ? "stop" : "play"} ${l.speaker}: ${l.text}`}>
                {playing === l.id ? "■" : "▶"}
              </button>
            ) : (
              <span className={p.noTake}>{l.taken ? "take not here" : "no take"}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function EndingBanner({ ending, onRestart }: { readonly ending: Ending; readonly onRestart: () => void }) {
  return (
    <div className={p.ending} data-kind={ending.kind}>
      <span className={p.endKind}>
        <i className={p.diamond} aria-hidden="true" />
        {ending.kind} ending
      </span>
      <span className={p.endName}>{ending.name}</span>
      <button type="button" className={p.restart} onClick={onRestart}>
        start again
      </button>
    </div>
  );
}

function FlagEdit({ flag, value, onSet }: { readonly flag: Flag; readonly value: FlagValue; readonly onSet: (v: FlagValue) => void }) {
  if (flag.type === "bool")
    return (
      <button type="button" className={p.flagToggle} aria-pressed={value === true} onClick={() => onSet(value !== true)} aria-label={`${flag.name}: ${String(value)}`}>
        {String(value)}
      </button>
    );
  if (flag.type === "enum")
    return <Select label={flag.name} options={(flag.values ?? []).map((v) => ({ value: v, label: v }))} value={String(value)} onChange={(v) => onSet(v)} />;
  return (
    <Field
      label={flag.name}
      type="number"
      step={1}
      value={String(value)}
      onChange={(v) => {
        const n = Number(v);
        if (v.trim() !== "" && Number.isInteger(n)) onSet(n);
      }}
    />
  );
}

export function FlagPanel({ flags, state, changed, onSet }: { readonly flags: readonly Flag[]; readonly state: FlagState; readonly changed: ReadonlySet<string>; readonly onSet: (name: string, v: FlagValue) => void }) {
  return (
    <section className={p.flags} aria-label="Flags">
      <span className={p.flagsHead}>
        flags <b>{flags.length}</b>
        {changed.size > 0 && <span className={p.flagsChanged}>{changed.size} changed</span>}
      </span>
      <dl className={p.flagList}>
        {flags.map((f) => {
          const v = state[f.name] ?? f.initial;
          return (
            <div key={f.name} className={p.flag} data-changed={changed.has(f.name) ? "" : undefined} data-moved={v !== f.initial ? "" : undefined}>
              <dt>{f.name}</dt>
              <dd>
                <FlagEdit flag={f} value={v} onSet={(x) => onSet(f.name, x)} />
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function PathStrip({ walk, screens, elsewhere, onJump, label }: { readonly walk: Walk; readonly screens: ReadonlyMap<string, PlayScreen>; readonly elsewhere: string; readonly onJump?: (at: number) => void; readonly label: string }) {
  return (
    <ol className={p.path} aria-label={label}>
      {walk.map((st, i) => {
        const s = screens.get(st.screen);
        const here = i === walk.length - 1;
        return (
          <li key={`${i}-${st.screen}`} className={p.step} data-here={here && onJump !== undefined ? "" : undefined}>
            <button type="button" className={p.stepBtn} disabled={here || onJump === undefined} onClick={() => onJump?.(i)} aria-label={`${i + 1}. ${s?.title ?? st.screen}${st.via !== undefined && "choice" in st.via ? `, by ${st.via.label}` : ""}`}>
              {s?.picture !== undefined ? <Plate src={s.picture} alt="" width={160} lazy className={p.stepPic} /> : <PlateMissing label={s?.drawn === true ? elsewhere : "not drawn"} className={p.stepPic} />}
              <span className={p.stepNo}>{i + 1}</span>
            </button>
            {st.via !== undefined && "choice" in st.via && i > 0 && <span className={p.stepVia}>{st.via.label}</span>}
          </li>
        );
      })}
    </ol>
  );
}
