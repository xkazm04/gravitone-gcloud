"use client";

// THE AGENT BAR, on top of the room as the winner placed it (games-story-tree-r2 C/1 room.css 69-120): who is at the
// game, the last turn, what the agent proposes, the composer, and the production's MADE and STUCK lines.
//
// Drawn with the @gt/ui conversation shell since spark games WP8: the last turn and `say waits` are its LastTurn, a
// branch proposal its ProposalFrame (dense, a row in the bar), the composer its ChatBar with Presence as the lead. The
// bar stays at the top - the shell's drawer is the song lab's bottom edge, and this room's layers put the agent over
// the ribbon and the stage - so no ChatDrawer and no Transcript here.
//
// The relay is lib/games/relay.ts: the composer files the owner's words as a `games.say` with the screen in hand as its
// focus; the agent (the /game-agent skill over the MCP door) reads them, does the work and answers with a `games.turn`,
// whose words are the bar's last turn. Presence is the agent's token (../_live/read.ts): listening, idle (a say waits in
// the inbox for its next look) or nobody. A branch proposal the game holds is kept - one or more of its options, by
// the owner's pick, the frame's body holding the option toggles and the confirm - or removed; a kept one stays, its
// screens in the game. The row's free places carry directions in one press (./Direct.tsx, the inspector's spelling).
// With the Look department's menus up, the composer's words go with the menus on the monitor named after them
// (../_look/menus/source.ts): a say holds a screen and nothing else, and "darker" is said of what is looked at.
// The app never calls a model.
import dynamic from "next/dynamic";
import { memo, useState } from "react";

import type { BranchProposal } from "@gt/domain/game";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ChatBar } from "@gt/ui/components/conversation/ChatBar.tsx";
import { LastTurn } from "@gt/ui/components/conversation/LastTurn.tsx";
import type { PresenceState } from "@gt/ui/components/conversation/Presence.tsx";
import { ProposalFrame } from "@gt/ui/components/conversation/ProposalFrame.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import { sayRoom, sayWith, type OnMonitor } from "../_look/menus/source.ts";
import type { RoomPresence } from "../_live/types.ts";
import { Direct, Locked } from "./Direct.tsx";
import type { AuditionActs } from "./Audition.tsx";
import { useLive, useRoom } from "./RoomContext.tsx";
import { fmt } from "./words.ts";
import a from "./agent.module.css";

// tiger S1: the audition loads on its press; until the page hands the room its acts, the press is not drawn.
const Audition = dynamic(() => import("./Audition.tsx").then((x) => x.Audition), { ssr: false });

const PRESENCE: Readonly<Record<RoomPresence, PresenceState>> = { listening: "listening", idle: "idle", none: "nobody" };
const LISTENER = "/game-agent";
/** What the door takes of one say (../_actions/inputs.ts sayInput). */
const SAY_MAX = 2000;

function Proposal({ p }: { readonly p: BranchProposal }) {
  const { m, acts, refresh, locked } = useRoom();
  const [picking, setPicking] = useState(false);
  const [kept, setKept] = useState<readonly number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [hearing, setHearing] = useState(false);
  const aud = acts as typeof acts & Partial<AuditionActs>;
  const words = `${p.options.length} branches from ${p.from}`;
  const run = async (fn: () => ReturnType<typeof acts.dropBranch>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    setPicking(false);
    refresh();
  };
  const slug = m.view.game.slug;
  const off = locked !== undefined || busy;
  const optionName = (k: number): string => {
    const first = p.options[k]?.find((s) => s.id !== p.from) ?? p.options[k]?.[0];
    return `option ${k + 1}${first === undefined ? "" : `: ${first.id} ${first.title}`}`;
  };
  const picked = kept.map((k) => k + 1).join(" · ");
  return (
    <ProposalFrame
      verb="branch"
      title={words}
      dense
      answered={p.kept === undefined ? null : { outcome: "accepted" }}
      outcomeLabels={{ accepted: `kept ${(p.kept ?? []).map((k) => k + 1).join(" · ")}` }}
      disabled={off}
      {...(picking ? {} : { onAccept: () => setPicking(true) })}
      onDismiss={picking ? () => setPicking(false) : () => void run(() => acts.dropBranch({ slug, proposalId: p.id }))}
      acceptLabel="Keep"
      dismissLabel={picking ? "Cancel" : "Remove"}
    >
      {picking && p.kept === undefined && (
        <span className={a.options} role="group" aria-label={`options of ${words}`}>
          {p.options.map((_, k) => (
            <Toggle key={k} label={`${k + 1}`} name={optionName(k)} on={kept.includes(k)} onToggle={(on) => setKept((x) => (on ? [...x, k] : x.filter((y) => y !== k)))} />
          ))}
          <Button label={kept.length === 0 ? "Keep" : `Keep ${picked}`} tone="cyan" solid size="sm" disabled={off || kept.length === 0} pending={busy} onPress={() => void run(() => acts.keepBranch({ slug, proposalId: p.id, kept: [...kept] }))} />
        </span>
      )}
      {p.kept === undefined && aud.audition !== undefined && <Button label="Audition" size="sm" disabled={busy} onPress={() => setHearing(true)} />}
      {error !== undefined && <ErrorLine message={error} live />}
      {hearing && aud.audition !== undefined && aud.keepAuditioned !== undefined && <Audition p={p} acts={{ audition: aud.audition, keepAuditioned: aud.keepAuditioned }} onClose={() => setHearing(false)} onKept={refresh} />}
    </ProposalFrame>
  );
}

export const AgentBar = memo(function AgentBar({ on }: { readonly on?: OnMonitor | undefined }) {
  const { m, s, dispatch, acts, refresh, locked, play } = useRoom();
  const live = useLive();
  // tiger C1: the turn answers a say from play - the same walk, on the game as it is now.
  const there = live.turn?.there;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const v = m.view;
  const d = v.departments;
  const focus = m.screen.has(s.sel) ? s.sel : undefined;
  const props = (v.game.proposals ?? []).slice(-3);
  const ending = focus === undefined ? true : m.screen.get(focus)?.ending !== undefined;
  const suggestions = [...(ending ? [] : [`three branches from ${focus}`]), ...(focus === undefined ? [] : [`redraw ${focus}`, `record the lines of ${focus}`])].slice(0, 3 - props.length);
  const send = async (): Promise<void> => {
    const t = text.trim();
    if (busy || t === "") return;
    setBusy(true);
    setError(undefined);
    const r = await acts.say({ slug: v.game.slug, text: sayWith(t, on), ...(focus === undefined ? {} : { focus }) });
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    setText("");
    refresh();
  };
  return (
    <section className={a.dock} data-role="agent-bar" aria-label="Agent">
      <div className={a.left}>
        <div className={a.status}>
          <Chip label="agent" tone="violet" dot casing="lower" />
          <LastTurn text={live.turn?.text ?? null} waiting={live.waiting ? (live.say?.text ?? "") : null} />
          {there !== undefined && <Button label="play there" size="sm" tone="cyan" onPress={() => play(there.focus, { picks: there.walk.picks, to: there.focus, ...(there.walk.fails === undefined ? {} : { fails: there.walk.fails }) })} />}
          <Locked />
        </div>
        {props.length + suggestions.length > 0 && (
          <div className={a.propsRow}>
            <span className={a.propsHead}>Proposes</span>
            <ul className={a.props}>
              {props.map((p) => (
                <li key={p.id} aria-label={`branch: ${p.options.length} branches from ${p.from}`}>
                  <Proposal p={p} />
                </li>
              ))}
              {focus !== undefined &&
                suggestions.map((w) => (
                  <li key={w} data-say="">
                    <Direct words={w} focus={focus} />
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>
      <div className={a.right}>
        <ChatBar
          label="Direction for the agent"
          value={text}
          onChange={setText}
          onSend={() => void send()}
          sending={busy}
          disabled={locked !== undefined}
          placeholder={locked === undefined ? (on?.short ?? `direction · ${s.sel}`) : `read-only · ${locked}`}
          maxLength={sayRoom(SAY_MAX, on)}
          presence={PRESENCE[live.presence]}
          listener={LISTENER}
        />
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
