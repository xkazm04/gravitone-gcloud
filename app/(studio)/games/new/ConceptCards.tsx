// THE THREE CONCEPTS as cards: each a premise, a look and its roles, the agent's words verbatim; and the three slots
// they land in while none is written. The pick is the owner's (./ConceptsStep.tsx hands it in).
import type { CSSProperties, ReactNode } from "react";

import type { GameConcept } from "@gt/domain/game";

import s from "./new.module.css";

const TONES = ["cyan", "violet", "amber"] as const;

export function ConceptSlots({ waiting = false }: { readonly waiting?: boolean }) {
  return (
    <ol className={s.cards} aria-label="Concepts">
      {TONES.map((t, i) => (
        <li key={t} className={s.slot} data-tone={t} data-waiting={waiting ? "" : undefined} style={{ "--i": i } as CSSProperties}>
          <span className={s.slotNo}>concept {i + 1}</span>
          <span className={s.slotWho}>{waiting ? "the agent writes" : "after the title"}</span>
        </li>
      ))}
    </ol>
  );
}

export function ConceptCard({ c, i, act }: { readonly c: GameConcept; readonly i: number; readonly act: ReactNode }) {
  return (
    <li className={s.card} data-tone={TONES[i % TONES.length]} data-picked={c.picked === true ? "" : undefined} style={{ "--i": i } as CSSProperties}>
      <span className={s.cardNo}>concept {i + 1}</span>
      <h2 className={s.cardTitle}>{c.title}</h2>
      <p className={s.premise}>{c.premise}</p>
      <div className={s.look}>
        <span className={s.label}>look</span>
        <p className={s.lookText}>{c.look}</p>
      </div>
      <div className={s.roles}>
        <span className={s.label}>roles · {c.roles.length}</span>
        <ul className={s.roleList}>
          {c.roles.map((r) => (
            <li key={r.name} className={s.role}>
              <span className={s.roleFace} aria-hidden="true">
                {r.name.charAt(0).toUpperCase()}
              </span>
              <span className={s.roleText}>
                <b>{r.name}</b>
                <span>{r.card}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className={s.cardFoot}>{act}</div>
    </li>
  );
}
