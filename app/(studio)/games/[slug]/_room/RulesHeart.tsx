"use client";

// THE HEART MECHANIC'S PARAMS AND ITS FLAGS ON THE RULES DESK (spark dating-sim WP-E). Her hidden values are rows of a name
// and the most the value reaches (3..10), up to four; a value's id follows its name while no flag holds it yet, and is kept
// once one does (a heart flag is named by it: @gt/domain/gameHeart heartFlagName). Under the switch, when roles with a heart
// lack a value's flag, or hold one whose bounds the value no longer has, one press writes them all (../_actions/heart.ts):
// the agent normally writes them.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field } from "@gt/ui/components/field/Field.tsx";
import { Stepper } from "@gt/ui/components/seg/Stepper.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { HEART_MAX, HEART_VALUE_RE, type HeartValue } from "@gt/domain/gameHeart";
import type { GameMechanics } from "@gt/domain/gameMechanics";

import { missingHeartFlags, reboundHeartFlags } from "../_actions/heartFlags.ts";
import { useRoom } from "./RoomContext.tsx";
import k from "./rules.module.css";

export const isHeartValues = (v: unknown): v is readonly HeartValue[] =>
  Array.isArray(v) && v.every((x) => typeof x === "object" && x !== null && "id" in x && "name" in x && "max" in x);

/** "Warm Welcome!" -> "warm-welcome", unique among `taken`; "value" when the name holds no letter. */
export function valueIdOf(name: string, taken: readonly string[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+/, "").replace(/-+$/, "").slice(0, 17) || "value";
  let id = base;
  for (let n = 2; taken.includes(id) || !HEART_VALUE_RE.test(id); n += 1) id = `${base}-${n}`;
  return id;
}

export function HeartValues({ name, values, onChange }: { readonly name: string; readonly values: readonly HeartValue[]; readonly onChange: (next: readonly HeartValue[]) => void }) {
  const { m } = useRoom();
  const [words, setWords] = useState<Readonly<Record<number, string>>>({});
  const [means, setMeans] = useState<Readonly<Record<number, string>>>({});
  const flagged = new Set(m.view.game.flags.flatMap((f) => (f.heart === undefined ? [] : [f.heart])));
  const others = (i: number): readonly string[] => values.filter((_, j) => j !== i).map((v) => v.id);
  const rename = (i: number): void => {
    const w = words[i]?.trim().slice(0, HEART_MAX.name);
    setWords(({ [i]: _gone, ...rest }) => rest);
    const v = values[i];
    if (v === undefined || w === undefined || w === "" || w === v.name) return;
    const id = flagged.has(v.id) ? v.id : valueIdOf(w, others(i));
    onChange(values.map((x, j) => (j === i ? { ...x, id, name: w } : x)));
  };
  // A value's meaning goes to the model beside its name (HeartValue.what); emptied, the name alone is sent.
  const mean = (i: number): void => {
    const w = means[i]?.trim().slice(0, HEART_MAX.what);
    setMeans(({ [i]: _gone, ...rest }) => rest);
    const v = values[i];
    if (v === undefined || w === undefined || w === (v.what ?? "")) return;
    onChange(values.map((x, j) => (j !== i ? x : w === "" ? (({ what: _w, ...rest }) => rest)(x) : { ...x, what: w })));
  };
  const step = (i: number, d: 1 | -1): void =>
    onChange(values.map((x, j) => (j === i ? { ...x, max: Math.min(HEART_MAX.valueMaxMax, Math.max(HEART_MAX.valueMaxMin, x.max + d)) } : x)));
  const add = (): void => {
    const label = `Value ${values.length + 1}`;
    onChange([...values, { id: valueIdOf(label, values.map((v) => v.id)), name: label, max: 6 }]);
  };
  return (
    <div className={k.bands} role="group" aria-label={name}>
      {values.map((v, i) => (
        <div key={i} className={k.value} data-role="heart-value">
          <Field label={`${name}: value ${i + 1}`} value={words[i] ?? v.name} maxLength={HEART_MAX.name} onChange={(x) => setWords((ws) => ({ ...ws, [i]: x }))} onBlur={() => rename(i)} onKeyDown={(e) => e.key === "Enter" && rename(i)} />
          <Stepper label={`${name}: ${v.name} reaches`} valueText={`up to ${v.max}`} onPrev={() => step(i, -1)} onNext={() => step(i, 1)}>
            0..{v.max}
          </Stepper>
          <span className={k.edge}>{v.id}</span>
          <Field label={`${name}: ${v.name} means`} value={means[i] ?? v.what ?? ""} maxLength={HEART_MAX.what} onChange={(x) => setMeans((ms) => ({ ...ms, [i]: x }))} onBlur={() => mean(i)} onKeyDown={(e) => e.key === "Enter" && mean(i)} />
          {values.length > 1 && <Button label="drop" size="sm" tone="rose" onPress={() => onChange(values.filter((_, j) => j !== i))} />}
        </div>
      ))}
      {values.length < HEART_MAX.values && <Button label="+ value" size="sm" onPress={add} />}
    </div>
  );
}

/** Under the heart switch: the flags roles with a heart lack, and the press that adds them. */
export function HeartFlagsOffer({ mechanics }: { readonly mechanics: GameMechanics | undefined }) {
  const { m, acts, refresh, locked } = useRoom();
  const g = m.view.game;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const act = acts.heart?.heartFlags;
  const missing = missingHeartFlags({ ...g, mechanics });
  const rebound = reboundHeartFlags({ ...g, mechanics });
  const n = missing.length + rebound.length;
  if (mechanics?.heart === undefined || n === 0) return null;
  const press = async (): Promise<void> => {
    if (act === undefined || busy) return;
    setBusy(true);
    setError(undefined);
    const r = await act({ slug: g.slug }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
    setBusy(false);
    if (!r.ok) setError(r.error.error);
    else refresh();
  };
  return (
    <div className={k.params} data-role="heart-flags">
      {missing.length > 0 && <Tally value={missing.length} label="missing" />}
      {rebound.length > 0 && <Tally value={rebound.length} label="bounds moved" />}
      <span className={k.paramKey}>{[...missing, ...rebound].map((f) => `${f.name} 0..${f.max ?? 0}`).join(" · ")}</span>
      <Button label={`write ${n} heart flag${n === 1 ? "" : "s"}`} size="sm" tone="cyan" pending={busy} disabled={act === undefined || locked !== undefined} onPress={() => void press()} />
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}
