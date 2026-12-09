"use client";

// THE OWNER'S CONDITION AND WRITES, PICKED FROM THE DECLARED FLAGS (tiger C4; @gt/domain/gameWhenPick): each row a flag, what is
// said of it and a value from its own short list, rows joined by all or any. A condition deeper than that reads in words and
// stays the agent's: it is drawn, never edited here. The writes are the same rows over set and add.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Field, Select } from "@gt/ui/components/field/Field.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import type { Assign, Flag } from "@gt/domain/game";
import type { Cond } from "@gt/domain/gameExpr";
import { freshRow, freshSet, type Picked } from "@gt/domain/gameWhenPick";

import k from "./ways.module.css";

const flagOptions = (flags: readonly Flag[]) => flags.map((f) => ({ value: f.name, label: f.name.replace(/_/g, " ") }));
const flagOf = (flags: readonly Flag[], name: string): Flag | undefined => flags.find((f) => f.name === name);

/** A whole number from a field, held inside the flag's bounds. */
function whole(raw: string, f: Flag | undefined): number {
  const n = Math.trunc(Number(raw));
  const v = Number.isFinite(n) ? n : 0;
  return Math.min(f?.max ?? Number.MAX_SAFE_INTEGER, Math.max(f?.min ?? Number.MIN_SAFE_INTEGER, v));
}

/** One comparison's op and value, as the flag's type lets it be said. */
function CondValue({ f, c, onChange }: { readonly f: Flag; readonly c: Cond; readonly onChange: (c: Cond) => void }) {
  if (f.type === "bool") {
    const is = (c.op === "eq") === (c.value === true);
    return <Select label={`${f.name}: is or is not`} value={is ? "is" : "not"} options={[{ value: "is", label: "is" }, { value: "not", label: "is not" }]} onChange={(v) => onChange({ flag: f.name, op: "eq", value: v === "is" })} />;
  }
  if (f.type === "enum") {
    return (
      <>
        <Select label={`${f.name}: is or is not`} value={c.op === "ne" ? "ne" : "eq"} options={[{ value: "eq", label: "is" }, { value: "ne", label: "is not" }]} onChange={(op) => onChange({ ...c, op })} />
        <Select label={`${f.name}: value`} value={String(c.value)} options={(f.values ?? []).map((v) => ({ value: v, label: v.replace(/_/g, " ") }))} onChange={(value) => onChange({ ...c, value })} />
      </>
    );
  }
  const op = c.op === "gt" || c.op === "lt" ? c.op : "eq";
  return (
    <>
      <Select label={`${f.name}: above, below or equal`} value={op} options={[{ value: "gt", label: "above" }, { value: "lt", label: "below" }, { value: "eq", label: "equal" }]} onChange={(o) => onChange({ ...c, op: o })} />
      <Field label={`${f.name}: value`} type="number" value={String(c.value)} {...(f.min === undefined ? {} : { min: f.min })} step={1} onChange={(raw) => onChange({ ...c, value: whole(raw, f) })} />
    </>
  );
}

export function WhenPicker({ flags, value, onChange, words, label }: { readonly flags: readonly Flag[]; readonly value: Picked | null; readonly onChange: (p: Picked) => void; readonly words?: string; readonly label: string }) {
  if (value === null)
    return (
      <div className={k.pick} role="group" aria-label={label}>
        <Chip label={words ?? "deeper condition"} casing="lower" />
        <Chip label="agent's" tone="violet" />
      </div>
    );
  const set = (i: number, c: Cond): void => onChange({ ...value, rows: value.rows.map((r, j) => (j === i ? c : r)) });
  const unused = flags.find((f) => !value.rows.some((r) => r.flag === f.name)) ?? flags[0];
  return (
    <div className={k.pick} role="group" aria-label={label}>
      {value.rows.length > 1 && <Seg label={`${label}: join`} value={value.join} options={[{ value: "all", label: "all" }, { value: "any", label: "any" }]} onChange={(join) => onChange({ ...value, join })} />}
      {value.rows.map((c, i) => {
        const f = flagOf(flags, c.flag);
        return (
          <div key={i} className={k.pickRow}>
            <Select label={`${label}: flag ${i + 1}`} value={c.flag} options={flagOptions(flags)} onChange={(name) => onChange({ ...value, rows: value.rows.map((r, j) => (j === i ? freshRow(flagOf(flags, name) as Flag) : r)) })} />
            {f === undefined ? <Chip label={`${c.flag}: undeclared`} tone="rose" /> : <CondValue f={f} c={c} onChange={(x) => set(i, x)} />}
            <Button label="remove" size="sm" onPress={() => onChange({ ...value, rows: value.rows.filter((_, j) => j !== i) })} />
          </div>
        );
      })}
      {unused !== undefined && <Button label={value.rows.length === 0 ? "condition" : "and"} size="sm" onPress={() => onChange({ ...value, rows: [...value.rows, freshRow(unused)] })} />}
    </div>
  );
}

/** One write's op and value. */
function SetValue({ f, a, onChange }: { readonly f: Flag; readonly a: Assign; readonly onChange: (a: Assign) => void }) {
  if (f.type === "bool") return <Select label={`${f.name}: set to`} value={a.value === true ? "yes" : "no"} options={[{ value: "yes", label: "yes" }, { value: "no", label: "no" }]} onChange={(v) => onChange({ flag: f.name, op: "set", value: v === "yes" })} />;
  if (f.type === "enum") return <Select label={`${f.name}: set to`} value={String(a.value)} options={(f.values ?? []).map((v) => ({ value: v, label: v.replace(/_/g, " ") }))} onChange={(value) => onChange({ flag: f.name, op: "set", value })} />;
  return (
    <>
      <Select label={`${f.name}: add or set`} value={a.op} options={[{ value: "add", label: "add" }, { value: "set", label: "set to" }]} onChange={(op) => onChange({ ...a, op })} />
      <Field label={`${f.name}: by`} type="number" value={String(a.value)} step={1} onChange={(raw) => onChange({ ...a, value: a.op === "add" ? whole(raw, undefined) : whole(raw, f) })} />
    </>
  );
}

export function SetsPicker({ flags, value, onChange, label }: { readonly flags: readonly Flag[]; readonly value: readonly Assign[]; readonly onChange: (a: readonly Assign[]) => void; readonly label: string }) {
  const unused = flags.find((f) => !value.some((a) => a.flag === f.name)) ?? flags[0];
  return (
    <div className={k.pick} role="group" aria-label={label}>
      {value.map((a, i) => {
        const f = flagOf(flags, a.flag);
        return (
          <div key={i} className={k.pickRow}>
            <Select label={`${label}: flag ${i + 1}`} value={a.flag} options={flagOptions(flags)} onChange={(name) => onChange(value.map((x, j) => (j === i ? freshSet(flagOf(flags, name) as Flag) : x)))} />
            {f === undefined ? <Chip label={`${a.flag}: undeclared`} tone="rose" /> : <SetValue f={f} a={a} onChange={(x) => onChange(value.map((y, j) => (j === i ? x : y)))} />}
            <Button label="remove" size="sm" onPress={() => onChange(value.filter((_, j) => j !== i))} />
          </div>
        );
      })}
      {unused !== undefined && <Button label="write" size="sm" onPress={() => onChange([...value, freshSet(unused)])} />}
    </div>
  );
}

