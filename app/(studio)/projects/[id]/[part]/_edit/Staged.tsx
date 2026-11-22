"use client";

// SCRIPT · THE STAGED REVISION (tiger C3a). Above the document: what the revision does to the
// adopted chain, beat by beat (BeatCompare over lib/script/compare.ts), the seams its edit broke,
// the notes the model would not apply, the turn's receipt, and the staged gate's blocking findings.
// Over a blocking gate each finding is waived by name - the accept sends the waived list, and the
// server refuses one that leaves a finding out (registry quality-gates waiver-names-its-finding).
// It stays a choice, not a hard block (lib/script/versions.ts GateOverride). The sentences are the
// work's, verbatim; reading the comparison writes nothing.
import { useState } from "react";

import type { ScriptData } from "@gt/domain/partView";
import { BeatCompare } from "@gt/ui/components/beatcompare/BeatCompare.tsx";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { cx } from "@gt/ui/components/cx.ts";

import { Findings } from "./Findings.tsx";
import type { Send } from "./PartEditor.tsx";
import s from "./Editors.module.css";

type Staged = NonNullable<Extract<ScriptData, { face: "document" }>["staged"]>;
type Blocking = Staged["findings"][number];
const keyOf = (f: Blocking): string => `${f.renderId}|${f.rule}|${f.subject}|${f.at ?? ""}`;

export function StagedRevision({ staged, send, busy }: { readonly staged: Staged; readonly send: Send; readonly busy: boolean }) {
  const [waived, setWaived] = useState<ReadonlySet<string>>(new Set());
  const all = staged.findings;
  const n = all.filter((f) => waived.has(keyOf(f))).length;
  const toggle = (f: Blocking) =>
    setWaived((w) => {
      const next = new Set(w);
      if (next.has(keyOf(f))) next.delete(keyOf(f));
      else next.add(keyOf(f));
      return next;
    });
  const cmp = staged.compare;
  return (
    <div className={s.staged} data-staged={staged.id}>
      <div className={s.row}>
        <Chip label={staged.label} tone="amber" casing="lower" />
        <span className={cx(s.mono, s.grow)}>{staged.gate.blocked ? `gate blocks on ${staged.gate.blocking.join(", ")}` : "gate clean"}</span>
        {staged.gate.blocked ? (
          <Button
            label={`accept over the gate · ${n}/${all.length} waived`}
            size="sm"
            tone="amber"
            disabled={busy || n < all.length}
            onPress={() => send({ op: "accept-over-gate", versionId: staged.id, waived: all.filter((f) => waived.has(keyOf(f))).map((f) => ({ rule: f.rule, subject: f.subject, renderId: f.renderId, ...(f.at === undefined ? {} : { at: f.at }) })) })}
          />
        ) : (
          <Button label="accept" size="sm" tone="emerald" disabled={busy} onPress={() => send({ op: "accept", versionId: staged.id })} />
        )}
        <Button label="discard" size="sm" disabled={busy} onPress={() => send({ op: "discard-staged", versionId: staged.id })} />
      </div>
      {cmp !== null && cmp.engine === "model" && (
        <>
          {cmp.receipt !== null && <span className={s.mono}>{cmp.receipt}</span>}
          <BeatCompare label={`${staged.label} · ${cmp.renderId}`} rows={cmp.rows} />
          {cmp.chainBreaks.map((b) => (
            <p key={`${b.at}:${b.why}`} className={s.risk}>{`${b.at} — ${b.why}`}</p>
          ))}
          {cmp.modelRefusals.map((r) => (
            <p key={r.note} className={s.risk}>{`${r.note} — ${r.why}`}</p>
          ))}
        </>
      )}
      {cmp !== null && cmp.engine === "simulated" && cmp.weights.length > 0 && <BeatCompare label={`${staged.label} · ${cmp.renderId} · simulated`} weights={cmp.weights} />}
      {staged.refusals.map((r) => (
        <p key={r} className={s.risk}>
          {r}
        </p>
      ))}
      {all.length > 0 && (
        <>
          <Findings findings={all.map((f) => ({ ...f, verdict: "violation" as const }))} />
          <div className={s.chips} role="group" aria-label="waivers">
            {all.map((f) => (
              <Chip key={keyOf(f)} label={`waive ${f.rule} · ${f.subject}`} casing="lower" tone={waived.has(keyOf(f)) ? "amber" : "neutral"} pressed={waived.has(keyOf(f))} onPress={() => toggle(f)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
