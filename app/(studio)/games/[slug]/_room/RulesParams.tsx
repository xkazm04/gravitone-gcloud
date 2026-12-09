"use client";

// ONE MECHANIC'S PARAMS, DRAWN FROM THEIR SHAPE (spark game-mechanics WP-5): the registry (@gt/domain/gameMechanics MECHANICS)
// is the only list, so a param added there is drawn here without a line changed. A yes/no is a toggle, a word one of a known
// set (DICE, ODDS) a select, a number a stepper, a list of odds bands editable rows of a word and the chance it reaches, and
// the heart's values rows of a name and the most each reaches (./RulesHeart.tsx).
// Every change hands back the mechanic's whole params; the desk writes them.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Field, Select } from "@gt/ui/components/field/Field.tsx";
import { Stepper } from "@gt/ui/components/seg/Stepper.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";
import { GAME_MAX } from "@gt/domain/game";
import { DICE, MECHANICS_MAX, ODDS, type OddsBand } from "@gt/domain/gameMechanics";
import { WORLD_MAX } from "@gt/domain/gameWorld";

import { HeartValues, isHeartValues } from "./RulesHeart.tsx";
import { pct } from "./rulesWords.ts";
import k from "./rules.module.css";

type Params = Readonly<Record<string, unknown>>;

/** The word sets a string param may be one of. */
const SETS: readonly (readonly string[])[] = [DICE, ODDS];
/** A number param's range; one not named here takes 0..99. */
const RANGE: Readonly<Record<string, readonly [number, number]>> = { turnsMax: [1, GAME_MAX.liveTurns], paintsPerRun: [0, WORLD_MAX.paintsPerRun] };

/** "playFrom" -> "play from". */
const said = (key: string): string => key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

const isBands = (v: unknown): v is readonly OddsBand[] => Array.isArray(v) && v.every((b) => typeof b === "object" && b !== null && "upTo" in b && "word" in b);

export function RulesParams({ name, params, onChange }: { readonly name: string; readonly params: Params; readonly onChange: (next: Params) => void }) {
  const put = (key: string, v: unknown): void => onChange({ ...params, [key]: v });
  return (
    <div className={k.params} role="group" aria-label={`${name} settings`}>
      {Object.entries(params).map(([key, v]) => {
        const label = said(key);
        if (typeof v === "boolean") return <Toggle key={key} label={label} on={v} name={`${name}: ${label}`} onToggle={(x) => put(key, x)} />;
        if (typeof v === "string") {
          const set = SETS.find((s) => s.includes(v)) ?? [v];
          return (
            <label key={key} className={k.param}>
              <span className={k.paramKey}>{label}</span>
              <Select label={`${name}: ${label}`} value={v} options={set.map((x) => ({ value: x, label: x }))} onChange={(x) => put(key, x)} />
            </label>
          );
        }
        if (typeof v === "number") {
          const [lo, hi] = RANGE[key] ?? [0, 99];
          return (
            <span key={key} className={k.param}>
              <span className={k.paramKey}>{label}</span>
              <Stepper label={`${name}: ${label}`} onPrev={() => put(key, Math.max(lo, v - 1))} onNext={() => put(key, Math.min(hi, v + 1))}>
                {v}
              </Stepper>
            </span>
          );
        }
        if (isHeartValues(v)) return <HeartValues key={key} name={`${name}: ${label}`} values={v} onChange={(x) => put(key, x)} />;
        if (isBands(v)) return <Bands key={key} name={`${name}: ${label}`} bands={v} onChange={(x) => put(key, x)} />;
        return null;
      })}
    </div>
  );
}

const STEP = 0.05;
const round2 = (x: number): number => Math.round(x * 100) / 100;

/** The bands without one; the band left last reaches 100%. */
const dropped = (bands: readonly OddsBand[], i: number): readonly OddsBand[] => {
  const left = bands.filter((_, j) => j !== i);
  return left.map((b, j) => (j === left.length - 1 ? { ...b, upTo: 1 } : b));
};

/** Odds bands: each a word and the chance it reaches, ascending; the last reaches 100%. A word is written when its field is
 *  left, an edge on each turn, a band added in the widest gap's middle. */
function Bands({ name, bands, onChange }: { readonly name: string; readonly bands: readonly OddsBand[]; readonly onChange: (next: readonly OddsBand[]) => void }) {
  const [words, setWords] = useState<Readonly<Record<number, string>>>({});
  const edge = (i: number, d: 1 | -1): void => {
    const lo = (bands[i - 1]?.upTo ?? 0) + 0.01;
    const hi = (bands[i + 1]?.upTo ?? 1) - 0.01;
    const b = bands[i];
    if (b === undefined) return;
    const upTo = round2(Math.min(hi, Math.max(lo, b.upTo + d * STEP)));
    onChange(bands.map((x, j) => (j === i ? { ...x, upTo } : x)));
  };
  const word = (i: number): void => {
    const w = words[i]?.trim();
    setWords(({ [i]: _gone, ...rest }) => rest);
    if (w === undefined || w === "" || w === bands[i]?.word) return;
    onChange(bands.map((x, j) => (j === i ? { ...x, word: w.slice(0, GAME_MAX.bandWord) } : x)));
  };
  const add = (): void => {
    let at = 0;
    let gap = 0;
    bands.forEach((b, i) => {
      const g = b.upTo - (bands[i - 1]?.upTo ?? 0);
      if (g > gap) [gap, at] = [g, i];
    });
    const upTo = round2((bands[at - 1]?.upTo ?? 0) + gap / 2);
    onChange([...bands.slice(0, at), { upTo, word: "even" }, ...bands.slice(at)]);
  };
  return (
    <div className={k.bands} role="group" aria-label={name}>
      {bands.map((b, i) => (
        <div key={i} className={k.band}>
          <Field label={`${name}: word ${i + 1}`} value={words[i] ?? b.word} maxLength={GAME_MAX.bandWord} onChange={(x) => setWords((ws) => ({ ...ws, [i]: x }))} onBlur={() => word(i)} onKeyDown={(e) => e.key === "Enter" && word(i)} />
          {i === bands.length - 1 ? (
            <span className={k.edge}>up to 100%</span>
          ) : (
            <Stepper label={`${name}: ${b.word} up to`} valueText={`${pct(b.upTo)}%`} onPrev={() => edge(i, -1)} onNext={() => edge(i, 1)}>
              up to {pct(b.upTo)}%
            </Stepper>
          )}
          {bands.length > MECHANICS_MAX.bandsMin && <Button label="drop" size="sm" tone="rose" onPress={() => onChange(dropped(bands, i))} />}
        </div>
      ))}
      {bands.length < MECHANICS_MAX.bandsMax && <Button label="+ band" size="sm" onPress={add} />}
    </div>
  );
}
