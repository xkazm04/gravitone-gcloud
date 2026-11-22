"use client";

// A DERIVED SHORT ON THE SCREEN (tiger S3): the lineage chips a child's research and script carry,
// the derived-short contract under a candidate's gate with a person's pass / fail per rule, and the
// parent's "derive short" act - a card, a clock and a pace, composed through the produce port.
// Shapes only (@gt/ui Chip, Button, Field, Select): the contract's rules and verdicts are the work.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { CONTRACT_RULES, type Candidate, type ContractRule, type LineageView } from "@gt/domain/partView";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field, Select } from "@gt/ui/components/field/Field.tsx";

import { settle } from "../../../../../_server/settle.ts";
import { Findings } from "./Findings.tsx";
import type { Send } from "./PartEditor.tsx";
import s from "./Editors.module.css";

/** Where a derived project came from, and whether the parent moved since. */
export function LineageChips({ lineage: l }: { readonly lineage: LineageView }) {
  return (
    <>
      <Chip label="derived from" value={l.parentTitle} casing="lower" href={`/projects/${encodeURIComponent(l.parentId)}/script`} name={`derived from ${l.parentTitle}, ${l.versionId}, ${l.focal}`} />
      <Chip label={l.focal} value={`${l.targetS} s · ${l.wpm} wpm`} casing="lower" />
      <Chip label="closure" value={l.closure.length} casing="lower" />
      {l.moved && <Chip label="moved" tone="amber" casing="lower" name={`${l.parentTitle} moved since ${l.versionId}`} />}
    </>
  );
}

const RULE_WORDS: Readonly<Record<ContractRule, string>> = { "complete-alone": "complete alone", "withheld-differs": "withheld question differs", "pointer-last": "pointer explicit and last", "no-parent-dependence": "no parent dependence" };

/** The contract's findings, and a person's verdict per rule on the adopted candidate. */
export function ContractChecks({ contract, adopted, send, busy }: { readonly contract: NonNullable<Candidate["contract"]>; readonly adopted: boolean; readonly send: Send; readonly busy: boolean }) {
  return (
    <section aria-label="derived-short contract">
      <div className={s.bar}>
        <Chip label="undecided" value={contract.undecided.length} tone={contract.undecided.length > 0 ? "amber" : "emerald"} casing="lower" />
      </div>
      <Findings findings={contract.findings} />
      {adopted &&
        CONTRACT_RULES.map((rule) => (
          <div key={rule} className={s.row} role="group" aria-label={RULE_WORDS[rule]} data-rule={rule}>
            <span className={`${s.grow} ${s.mono}`}>{RULE_WORDS[rule]}</span>
            <Button label="pass" size="sm" tone="emerald" disabled={busy} onPress={() => send({ op: "decide-check", rule, verdict: "pass" })} />
            <Button label="fail" size="sm" tone="rose" disabled={busy} onPress={() => send({ op: "decide-check", rule, verdict: "fail" })} />
          </div>
        ))}
    </section>
  );
}

/** The parent's act: one card, a clock and a pace, made into a short-form-clip project. */
export function DeriveShort({ projectId, versionId, cards }: { readonly projectId: string; readonly versionId: string; readonly cards: readonly { readonly value: string; readonly label: string }[] }) {
  const router = useRouter();
  const [card, setCard] = useState(cards[0]?.value ?? "");
  const [seconds, setSeconds] = useState("45");
  const [wpm, setWpm] = useState("150");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);
  if (cards.length === 0) return null;
  const go = (): void => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    // The produce port's compose action, loaded on the press: a "use server" module's client half is
    // a reference, and the static walk (tests/next-gates/client-closure.test.ts) cannot tell it apart.
    const call = import("../../../_port/actions.ts").then(({ compose }) => compose({ recipe: "film/short-form-clip", from: { projectId, versionId, cardId: card, targetS: Number(seconds), wpm: Number(wpm) } }));
    void settle(call)
      .then((r) => {
        if (r.ok) router.push(`/projects/${encodeURIComponent(r.value.id)}/research`);
        else setError(r.error.error);
      })
      .finally(() => {
        inflight.current = false;
        setBusy(false);
      });
  };
  return (
    <div className={s.row} role="group" aria-label="derive short">
      <Select label="claim" options={cards} value={card} onChange={setCard} />
      <Field label="seconds" type="number" min={15} step={1} value={seconds} onChange={setSeconds} />
      <Field label="words per minute" type="number" min={60} step={5} value={wpm} onChange={setWpm} />
      <Button label="derive short" size="sm" tone="emerald" pending={busy} onPress={go} />
      {error !== null && <ErrorLine message={error} live />}
    </div>
  );
}
