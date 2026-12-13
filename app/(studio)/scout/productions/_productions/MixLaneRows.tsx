"use client";

// THE MIX LANE'S ROWS (spark audio-control WP3; registry media-generation/video-assembly): one ruler, then picture, each
// voice line, each placed effect, the music - every block drawn to scale at its true start and length. A row's head holds
// what the operator moves: mute, solo, level, side, a nudge in milliseconds with a snap back to exactly zero, the cleanup
// preset, and `auto` beside every value that is an override (pressing it returns the key to automatic).
//
// The head is the lane's own, not @gt/ui's LaneHead: that head speaks a studio stem's role ("the tune", "the beat") and its
// controls cannot be held read-only, and a voice line or an effect is neither. Its parts are the kit's (Fader, Chip, Select).

import type { Ref } from "react";

import type { MixPlan, MixPlanClip } from "@gt/domain/production.mix";
import { MIX_LIMITS, MIX_PRESETS, type MixPreset } from "@gt/domain/production.mix.machine";
import { clockOf } from "@gt/ui/components/audio/mix.ts";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Clip } from "@gt/ui/components/desk/Clip.tsx";
import { Fader } from "@gt/ui/components/fader/Fader.tsx";
import { Select } from "@gt/ui/components/field/Field.tsx";

import { dbText, msText, panText, pct, secText, type ClipKey, type StripBlock } from "./MixLaneModel.ts";
import s from "./MixLane.module.css";

const L = MIX_LIMITS;
const NUDGES = [-100, -10, 10, 100] as const;

/** The second the playhead stands on, as a line across a track. */
function Playhead({ at, len }: { readonly at: number; readonly len: number }) {
  return <span className={s.playhead} style={{ left: `${pct(at, len)}%` }} aria-hidden="true" />;
}

/** `auto` beside an overridden value: the key back to automatic. Absent when the value is automatic already. */
function Auto({ on, name, readOnly, onPress }: { readonly on: boolean; readonly name: string; readonly readOnly: boolean; readonly onPress: () => void }) {
  if (!on) return null;
  return readOnly ? <Chip label="set" casing="lower" ghost name={`${name} set by hand`} /> : <Chip label="auto" casing="lower" name={`${name} back to automatic`} onPress={onPress} />;
}

export function RulerRow({ len, playhead, onPlayhead }: { readonly len: number; readonly playhead: number; readonly onPlayhead: (s: number) => void }) {
  const step = len > 30 ? 5 : len > 10 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(len / step) + 1 }, (_, i) => i * step);
  return (
    <>
      <div className={`${s.head} ${s.first}`}>
        <div className={s.ctl}>
          <span className={s.cap}>playhead</span>
          <span className={s.val}>{secText(playhead)}</span>
        </div>
      </div>
      <div className={`${s.ruler} ${s.first}`} data-ruler-s={len.toFixed(2)}>
        <Fader label="playhead" value={Math.min(playhead, len)} min={0} max={len} step={0.1} onChange={onPlayhead} valueText={`${secText(playhead)} of ${secText(len)}`} />
        <div className={s.ticks} aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className={s.tick} style={{ left: `${pct(t, len)}%` }} data-edge={t === 0 ? "start" : len - t < step / 2 ? "end" : undefined}>
              {clockOf(t)}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

export function PictureRow({ plan, strip, len, playhead, video }: { readonly plan: MixPlan; readonly strip: readonly StripBlock[]; readonly len: number; readonly playhead: number; readonly video: Ref<HTMLVideoElement> }) {
  const pic = plan.picture;
  const unplaced = strip.filter((b) => b.startS === undefined);
  return (
    <>
      <div className={s.head} data-mix-row="picture">
        <div className={s.top}>
          <Chip label="picture" tone="emerald" casing="lower" />
          <span className={s.name}>{pic === undefined ? "takes" : pic.cutId}</span>
        </div>
        <div className={s.ctl}>
          <span className={s.cap}>length</span>
          <span className={s.val}>{secText(pic?.durationS ?? strip.reduce((n, b) => n + (b.durS ?? 0), 0))}</span>
        </div>
      </div>
      <div className={`${s.track} ${s.picture}`}>
        {pic !== undefined ? (
          <span className={s.film} style={{ width: `${pct(pic.durationS, len)}%` }}>
            <Clip src={pic.href} label={`picture of ${pic.cutId}, muted`} muted preload="auto" ref={video} />
          </span>
        ) : (
          strip
            .filter((b) => b.startS !== undefined)
            .map((b) => (
              <span key={b.takeId} className={`${s.block} ${s.take}`} style={{ left: `${pct(b.startS ?? 0, len)}%`, width: `${pct(b.durS ?? 0, len)}%` }} data-take={b.takeId}>
                {b.takeId}
              </span>
            ))
        )}
        {pic === undefined && unplaced.length > 0 && (
          <span className={s.unplaced}>
            {unplaced.map((b) => (
              <Chip key={b.takeId} label={`${b.takeId} · ? s`} ghost casing="lower" name={`${b.takeId}, length unknown`} />
            ))}
          </span>
        )}
        <Playhead at={playhead} len={len} />
      </div>
    </>
  );
}

export type ClipRowActs = {
  readonly set: (id: string, values: { readonly offsetMs?: number; readonly gainDb?: number; readonly pan?: number; readonly mute?: boolean; readonly preset?: MixPreset }) => void;
  readonly reset: (id: string, keys: readonly ClipKey[]) => void;
  readonly solo: (id: string, on: boolean) => void;
  readonly remove: (id: string) => void;
};

export function ClipRow({ clip: c, len, playhead, readOnly, isSet, solo, acts }: { readonly clip: MixPlanClip; readonly len: number; readonly playhead: number; readonly readOnly: boolean; readonly isSet: (key: ClipKey) => boolean; readonly solo: boolean; readonly acts: ClipRowActs }) {
  const kind = c.kind === "line" ? "voice" : "sfx";
  const nudge = (d: number): void => acts.set(c.id, { offsetMs: Math.max(L.offsetMs.min, Math.min(L.offsetMs.max, c.offsetMs + d)) });
  return (
    <>
      <div className={s.head} data-mix-row={c.id}>
        <div className={s.top}>
          <Chip label={kind} tone={c.kind === "line" ? "cyan" : "amber"} casing="lower" />
          <span className={s.name}>{c.name}</span>
          {readOnly ? c.mute && <Chip label="muted" tone="rose" casing="lower" /> : <Chip label="mute" casing="lower" tone={c.mute ? "rose" : "neutral"} pressed={c.mute} name={`mute ${c.name}`} onPress={() => (c.mute ? acts.reset(c.id, ["mute"]) : acts.set(c.id, { mute: true }))} />}
          <Chip label="solo" casing="lower" tone={solo ? "cyan" : "neutral"} pressed={solo} name={`play only ${c.name}`} onPress={() => acts.solo(c.id, !solo)} />
        </div>
        <div className={s.ctl}>
          <span className={s.cap}>level</span>
          <Fader label={`level of ${c.name}`} value={c.gainDb} min={L.gainDb.min} max={L.gainDb.max} step={0.5} onChange={(v) => acts.set(c.id, { gainDb: v })} valueText={dbText(c.gainDb)} disabled={readOnly} />
          <span className={s.val}>{dbText(c.gainDb)}</span>
          <Auto on={isSet("gainDb")} name={`level of ${c.name}`} readOnly={readOnly} onPress={() => acts.reset(c.id, ["gainDb"])} />
        </div>
        <div className={s.ctl}>
          <span className={s.cap}>pan</span>
          <Fader label={`pan of ${c.name}`} value={c.pan} min={L.pan.min} max={L.pan.max} step={0.1} onChange={(v) => acts.set(c.id, { pan: Math.round(v * 10) / 10 })} valueText={panText(c.pan)} centred disabled={readOnly} />
          <span className={s.val}>{panText(c.pan)}</span>
          <Auto on={isSet("pan")} name={`pan of ${c.name}`} readOnly={readOnly} onPress={() => acts.reset(c.id, ["pan"])} />
        </div>
        <div className={`${s.ctl} ${s.nudge}`}>
          <span className={s.cap}>nudge</span>
          {!readOnly && NUDGES.map((d) => <Chip key={d} label={d < 0 ? `−${-d}` : `+${d}`} casing="lower" name={`${c.name} ${Math.abs(d)} ms ${d < 0 ? "earlier" : "later"}`} onPress={() => nudge(d)} />)}
          <span className={s.val}>{msText(c.offsetMs)}</span>
          {!readOnly && c.offsetMs !== 0 && <Chip label="0" casing="lower" name={`${c.name} back to 0 ms`} onPress={() => acts.reset(c.id, ["offsetMs"])} />}
        </div>
        <div className={s.ctl}>
          <span className={s.cap}>preset</span>
          {readOnly ? <Chip label={c.preset} casing="lower" /> : <Select label={`preset of ${c.name}`} options={MIX_PRESETS.map((value) => ({ value, label: value }))} value={c.preset} onChange={(v) => acts.set(c.id, { preset: v })} />}
          <Auto on={isSet("preset")} name={`preset of ${c.name}`} readOnly={readOnly} onPress={() => acts.reset(c.id, ["preset"])} />
          {!readOnly && c.kind === "sfx" && <Button label="Remove" size="sm" onPress={() => acts.remove(c.id)} />}
        </div>
      </div>
      <div className={s.track}>
        <span className={`${s.block} ${c.kind === "line" ? s.voice : s.sfx}`} style={{ left: `${pct(c.startS, len)}%`, width: `${pct(c.durS, len)}%` }} data-muted={c.mute} data-clip={c.id} data-start-s={c.startS.toFixed(3)}>
          {`${secText(c.startS)} · ${secText(c.durS)}`}
        </span>
        <Playhead at={playhead} len={len} />
      </div>
    </>
  );
}

export function MusicRow({ plan, len, playhead, solo, onSolo }: { readonly plan: MixPlan; readonly len: number; readonly playhead: number; readonly solo: boolean; readonly onSolo: (on: boolean) => void }) {
  const m = plan.music;
  return (
    <>
      <div className={s.head} data-mix-row="music">
        <div className={s.top}>
          <Chip label="music" tone="violet" casing="lower" />
          <span className={s.name}>{m === undefined ? "none" : m.kind}</span>
          {m !== undefined && <Chip label="solo" casing="lower" tone={solo ? "cyan" : "neutral"} pressed={solo} name={`play only the ${m.kind}`} onPress={() => onSolo(!solo)} />}
        </div>
        <div className={s.ctl}>
          <span className={s.cap}>bed</span>
          <span className={s.val}>{dbText(plan.bus.bedDb)}</span>
        </div>
      </div>
      <div className={s.track}>
        {m !== undefined && (
          <span className={`${s.block} ${s.music}`} style={{ left: "0%", width: "100%" }} data-music={m.kind}>
            {m.kind}
          </span>
        )}
        <Playhead at={playhead} len={len} />
      </div>
    </>
  );
}
