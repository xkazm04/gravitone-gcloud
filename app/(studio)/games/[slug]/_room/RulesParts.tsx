"use client";

// WHAT THE MECHANICS ADD TO THE SCREEN AND THE FLAG IN HAND (spark game-mechanics WP-5): a check's two outcomes side by side
// (its roll, its chance as the player is shown it, where success and failure lead and what each writes), a live screen's
// speaker, goal, turns and facts (a secret marked, with the condition that reveals it), and a flag's bounds, how it is shown
// and whose trust it is. They load with the inspector's need of them (./Inspector.tsx, ./InspectorLists.tsx): only a screen
// with a check or a live moment, or a flag with a mechanic's keys, draws one.
import type { Assign, Choice, Flag, Screen } from "@gt/domain/game";

import { CondChip, Face, SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import { chanceWords, flagRuleWords, rollWords, turnsWords } from "./rulesWords.ts";
import k from "./rules.module.css";

/** The chips of a flag's mechanics, inside its row of the flags list. */
export function FlagRules({ flag }: { readonly flag: Flag }) {
  const { m } = useRoom();
  return (
    <span className={k.flagRules}>
      {flagRuleWords(flag, m.roleName).map((w) => (
        <span key={w} className={k.flagRule}>
          {w}
        </span>
      ))}
    </span>
  );
}

/** A screen's checks and its live moment. */
export function ScreenRules({ screen }: { readonly screen: Screen }) {
  const checked = screen.choices.filter((c): c is Choice & { readonly check: NonNullable<Choice["check"]> } => c.check !== undefined);
  return (
    <>
      {checked.length > 0 && <SectionLabel variant="panel" text="Checks" count={checked.length} />}
      {checked.map((c) => (
        <CheckRow key={c.id} choice={c} />
      ))}
      {screen.live !== undefined && <LiveRows live={screen.live} choices={screen.choices.length} />}
    </>
  );
}

function Outcome({ word, to, sets, tone }: { readonly word: string; readonly to: string; readonly sets: readonly Assign[] | undefined; readonly tone: "ok" | "fail" }) {
  const { m, select } = useRoom();
  return (
    <button type="button" className={k.outcome} data-tone={tone} onClick={() => select(to, "centre")}>
      <span className={k.outcomeWord}>{word}</span>
      <span className={k.outcomeTo}>
        → <b>{to}</b> {m.screen.get(to)?.title ?? "no such screen"}
      </span>
      {(sets ?? []).map((a, n) => (
        <CondChip key={n} text={`sets: ${m.sets(a)}`} set />
      ))}
    </button>
  );
}

function CheckRow({ choice }: { readonly choice: Choice & { readonly check: NonNullable<Choice["check"]> } }) {
  const { m } = useRoom();
  const g = m.view.game;
  const c = choice.check;
  const start = c.stat === undefined ? 0 : g.flags.find((f) => f.name === c.stat)?.initial;
  const chance = chanceWords(c, g.mechanics, typeof start === "number" ? start : 0);
  return (
    <div className={k.check} data-role="check">
      <div className={k.checkHead}>
        <b>{choice.label}</b>
        <span className={k.roll}>{rollWords(c, g.mechanics)}</span>
        {chance !== undefined && <span className={k.chance}>{chance}</span>}
      </div>
      <div className={k.outcomes}>
        <Outcome word="success" to={choice.to} sets={choice.sets} tone="ok" />
        <Outcome word="fail" to={c.fail.to} sets={c.fail.sets} tone="fail" />
      </div>
    </div>
  );
}

function LiveRows({ live, choices }: { readonly live: NonNullable<Screen["live"]>; readonly choices: number }) {
  const { m } = useRoom();
  const secrets = live.facts.filter((f) => f.secret === true).length;
  return (
    <>
      <SectionLabel variant="panel" text="Live" count={`${turnsWords(live.turnsMax)} · ${choices} outcomes`} />
      <div className={k.live} data-role="live">
        <span className={k.speaker}>
          <Face role={live.roleId} size="voice" />
          <b>{m.roleName(live.roleId)}</b>
        </span>
        <p className={k.goal}>{live.goal}</p>
      </div>
      <SectionLabel variant="panel" text="Facts" count={secrets === 0 ? live.facts.length : `${live.facts.length} · ${secrets} secret`} />
      <ul className={k.facts}>
        {live.facts.map((f, n) => (
          <li key={n} className={k.fact} data-secret={f.secret === true ? "" : undefined}>
            {f.secret === true && <span className={k.secret}>secret</span>}
            {f.text}
            {f.revealWhen !== undefined && <CondChip text={m.when(f.revealWhen)} />}
          </li>
        ))}
      </ul>
    </>
  );
}
