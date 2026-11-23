"use client";

// THE AGENT BAR, on top of the room as the winner placed it (games-story-tree-r2 C/1 room.css 69-120): who is at the
// game, the last turn, what the agent proposes, the composer, and the production's MADE and STUCK lines.
//
// The relay is lib/games/relay.ts: the composer files the owner's words as a `games.say` with the screen in hand as its
// focus; the agent (the /game-agent skill over the MCP door) reads them, does the work and answers with a `games.turn`,
// whose words are the bar's last turn. Presence is the agent's token (../_live/read.ts): listening, idle (a say waits in
// the inbox for its next look) or no agent. A branch proposal the game holds is kept - one or more of its options, by
// the owner's pick - or removed; a kept one stays, its screens in the game. The row's free places carry directions in
// one press (three branches from the screen in hand, a redraw). The app never calls a model.
import { memo, useState } from "react";

import type { BranchProposal } from "@gt/domain/game";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field } from "@gt/ui/components/field/Field.tsx";

import type { RoomPresence } from "../_live/types.ts";
import { Locked } from "./Direct.tsx";
import { useRoom } from "./RoomContext.tsx";
import { fmt } from "./words.ts";
import a from "./agent.module.css";

const PRESENCE: Readonly<Record<RoomPresence, { readonly label: string; readonly tone: "emerald" | "amber" | "neutral" }>> = {
  listening: { label: "listening", tone: "emerald" },
  idle: { label: "idle", tone: "amber" },
  none: { label: "no agent", tone: "neutral" },
};

function Proposal({ p, onError }: { readonly p: BranchProposal; readonly onError: (e: string | undefined) => void }) {
  const { m, acts, refresh, locked } = useRoom();
  const [picking, setPicking] = useState(false);
  const [kept, setKept] = useState<readonly number[]>([]);
  const [busy, setBusy] = useState(false);
  const words = `${p.options.length} branches from ${p.from}`;
  const run = async (fn: () => ReturnType<typeof acts.dropBranch>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    onError(undefined);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return onError(r.error.error);
    setPicking(false);
    refresh();
  };
  const slug = m.view.game.slug;
  const off = locked !== undefined || busy;
  const optionName = (k: number): string => {
    const first = p.options[k]?.find((s) => s.id !== p.from) ?? p.options[k]?.[0];
    return `option ${k + 1}${first === undefined ? "" : `: ${first.id} ${first.title}`}`;
  };
  return (
    <li className={a.prop} aria-label={`branch: ${words}`} data-role="proposal">
      <span className={a.kind}>branch</span>
      <span className={a.words}>{words}</span>
      <span className={a.acts}>
        {p.kept !== undefined ? (
          <span className={a.kept}>kept {p.kept.map((k) => k + 1).join(" · ")}</span>
        ) : picking ? (
          <>
            {p.options.map((_, k) => (
              <button key={k} type="button" className={a.pbtn} aria-pressed={kept.includes(k)} aria-label={optionName(k)} disabled={off} onClick={() => setKept((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))}>
                {k + 1}
              </button>
            ))}
            <button type="button" className={a.pbtn} data-tone="keep" disabled={off || kept.length === 0} aria-busy={busy} aria-label={`keep option ${kept.map((k) => k + 1).join(", ")} of ${words}`} onClick={() => void run(() => acts.keepBranch({ slug, proposalId: p.id, kept: [...kept] }))}>
              keep
            </button>
            <button type="button" className={a.pbtn} aria-label="cancel" onClick={() => setPicking(false)}>
              ×
            </button>
          </>
        ) : (
          <>
            <button type="button" className={a.pbtn} disabled={off} aria-label={`keep ${words}`} onClick={() => setPicking(true)}>
              keep
            </button>
            <button type="button" className={a.pbtn} disabled={off} aria-busy={busy} aria-label={`remove ${words}`} onClick={() => void run(() => acts.dropBranch({ slug, proposalId: p.id }))}>
              remove
            </button>
          </>
        )}
      </span>
    </li>
  );
}

function Suggestion({ words, onSend }: { readonly words: string; readonly onSend: (w: string) => void }) {
  const { locked } = useRoom();
  return (
    <li className={a.prop} data-say="" aria-label={`direction: ${words}`}>
      <span className={a.kind}>say</span>
      <span className={a.words}>{words}</span>
      <span className={a.acts}>
        <button type="button" className={a.pbtn} disabled={locked !== undefined} aria-label={`send: ${words}`} onClick={() => onSend(words)}>
          send
        </button>
      </span>
    </li>
  );
}

export const AgentBar = memo(function AgentBar() {
  const { m, s, dispatch, acts, live, refresh, locked } = useRoom();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const v = m.view;
  const d = v.departments;
  const focus = m.screen.has(s.sel) ? s.sel : undefined;
  const props = (v.game.proposals ?? []).slice(-3);
  const ending = focus === undefined ? true : m.screen.get(focus)?.ending !== undefined;
  const suggestions = [...(ending ? [] : [`three branches from ${focus}`]), ...(focus === undefined ? [] : [`redraw ${focus}`, `record the lines of ${focus}`])].slice(0, 3 - props.length);
  const send = async (words: string): Promise<void> => {
    const t = words.trim();
    if (busy || t === "") return;
    setBusy(true);
    setError(undefined);
    const r = await acts.say({ slug: v.game.slug, text: t, ...(focus === undefined ? {} : { focus }) });
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    setText("");
    refresh();
  };
  const pres = PRESENCE[live.presence];
  return (
    <section className={a.dock} data-role="agent-bar" aria-label="Agent">
      <div className={a.left}>
        <div className={a.status}>
          <Chip label="agent" tone="violet" dot casing="lower" />
          <Chip label={pres.label} tone={pres.tone} ghost={live.presence === "none"} casing="lower" dot={live.presence === "listening"} />
          {live.waiting && <Chip label="say waits" tone="amber" casing="lower" name={`waiting for an answer to: ${live.say?.text ?? ""}`} />}
          <Locked />
          <span className={a.turn} data-role="agent-turn">
            {live.turn?.text ?? "no turns yet"}
          </span>
        </div>
        <div className={a.propsRow}>
          <span className={a.propsHead}>Proposes</span>
          <ul className={a.props}>
            {props.map((p) => (
              <Proposal key={p.id} p={p} onError={setError} />
            ))}
            {suggestions.map((w) => (
              <Suggestion key={w} words={w} onSend={(x) => void send(x)} />
            ))}
          </ul>
        </div>
      </div>
      <div className={a.right}>
        <form
          className={a.composer}
          onSubmit={(e) => {
            e.preventDefault();
            void send(text);
          }}
        >
          <Field label="Direction for the agent" value={text} onChange={setText} placeholder={locked === undefined ? `direction · ${s.sel}` : `read-only · ${locked}`} skin={a.field} disabled={locked !== undefined} maxLength={2000} />
          <Button label="Send" solid size="sm" disabled={locked !== undefined || text.trim() === ""} pending={busy} submit />
        </form>
        {(error ?? live.note) !== undefined && <ErrorLine message={error ?? live.note ?? ""} live />}
        <div className={a.sum}>
          <div className={a.made}>
            <span className={a.key}>made</span>
            <span className={a.val}>
              {fmt(d.screens)} screens · {fmt(d.lines)} lines · {fmt(d.drawn)} pictures
            </span>
          </div>
          <button type="button" className={a.stuck} onClick={() => dispatch({ type: "lens", lens: "voices" })}>
            <span className={a.key}>stuck</span>
            <span className={a.val}>
              {d.waiting.lines === 0 ? (
                "nothing waits"
              ) : (
                <>
                  <b>{fmt(d.waiting.lines)} takes</b> wait on <b>{d.waiting.voices} voices</b>
                </>
              )}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
});
