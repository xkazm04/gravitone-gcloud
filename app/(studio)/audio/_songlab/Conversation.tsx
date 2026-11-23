"use client";

// THE LAB'S CONVERSATION (spark audio-compose-unify S3; it replaced the director's band at the desk's top): the
// conversation shell's drawer on the desk's bottom edge (@gt/ui conversation/ChatDrawer.tsx) - the bracket keeps
// its full width over it. Open, every say and turn of the lab session (./useLabThread.ts, live off the `audio.lab`
// feed); closed, the newest answer and whatever was said after it. The bar is the shell's ChatBar: who listens
// (the studio's presence; /studio-agent in song-lab mode listens here), the 240-character direction, and in its
// tray the offered directions (a press sends one), the inbox count while nobody listens, and `scripted` on the
// fixture's side. A direction continues the session on screen; keep and remove are the owner's alone.
import { useState } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ChatBar } from "@gt/ui/components/conversation/ChatBar.tsx";
import { ChatDrawer } from "@gt/ui/components/conversation/ChatDrawer.tsx";
import { Transcript } from "@gt/ui/components/conversation/Transcript.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import type { ProposalView } from "@gt/ui/components/songlab/songlab.ts";

import type { ActionResult } from "../../../_server/actionCore.ts";
import { lastOf } from "./_port/director.ts";
import type { LabThreadView, LabTurnView } from "./_port/port.ts";
import { LabLast, LabTurn, type Press } from "./LabTurn.tsx";
import { useLabThread } from "./useLabThread.ts";
import s from "./Conversation.module.css";

export const DIRECTIONS = ["less chorus looping", "clearer lyrics", "darker beat", "master it like my reference", "shorter takes"] as const;
export const MAX_DIRECTION = 240;

type Decision = { readonly turnId: string; readonly proposalId: string };

export type ConversationActs = {
  readonly say: (input: { readonly text: string; readonly session?: string }) => Promise<ActionResult<unknown>>;
  readonly keep: (d: Decision) => Promise<ActionResult<unknown>>;
  readonly drop: (d: Decision) => Promise<ActionResult<unknown>>;
  readonly thread: () => Promise<ActionResult<LabThreadView>>;
};

export type ConversationProps = {
  readonly thread: LabThreadView;
  /** The live side's ledger seq (the feed's start); absent on the fixture's side. */
  readonly seq: number | undefined;
  readonly scripted: boolean;
  readonly acts: ConversationActs;
  /** A keep or a remove went: the desk reads again (a launch is a job in the queue). */
  readonly onDecided: () => void;
};

export function Conversation({ thread, seq, scripted, acts, onDecided }: ConversationProps) {
  const live = useLabThread(thread, { live: seq !== undefined, seq, read: acts.thread });
  const view = live.view;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [presses, setPresses] = useState<Readonly<Record<string, Press>>>({});

  const say = (words: string): void => {
    const text = words.trim().slice(0, MAX_DIRECTION);
    if (text === "" || sending) return;
    setSending(true);
    void acts.say({ text, ...(view.session === undefined ? {} : { session: view.session }) }).then(async (r) => {
      setSending(false);
      if (!r.ok) {
        setRefused(r.error.error);
        return;
      }
      setRefused(null);
      setDraft("");
      await live.reread();
    });
  };
  const decide = (p: ProposalView, act: (d: Decision) => Promise<ActionResult<unknown>>): void => {
    if (presses[p.id]?.kind === "pending") return;
    setPresses((was) => ({ ...was, [p.id]: { kind: "pending" } }));
    void act({ turnId: p.turnId, proposalId: p.id }).then(async (r) => {
      setPresses((was) => {
        const rest = Object.fromEntries(Object.entries(was).filter(([k]) => k !== p.id));
        return r.ok ? rest : { ...rest, [p.id]: { kind: "refused", reason: r.error.error } };
      });
      if (!r.ok) return;
      await live.reread();
      onDecided();
    });
  };
  const body = (t: LabTurnView) => (t.from === "agent" ? <LabTurn turn={t} presses={presses} onKeep={(p) => decide(p, acts.keep)} onDrop={(p) => decide(p, acts.drop)} /> : null);
  const tray = (
    <div className={s.tray} role="group" aria-label="directions">
      {DIRECTIONS.map((d) => (
        <Chip key={d} label={d} casing="lower" onPress={() => say(d)} />
      ))}
      {view.inbox > 0 && <Chip label="in inbox" value={view.inbox} tone="amber" casing="lower" />}
      {scripted && <Chip label="scripted" ghost casing="lower" />}
    </div>
  );
  const unanswered = view.turns.reduce((n, t) => n + (t.from === "agent" ? t.proposals.filter((p) => p.state === "open").length : 0), 0);
  const errors = [live.error, refused].filter((e): e is string => e !== null);

  return (
    <div className={s.dock} data-role="sl-conversation">
      {errors.map((e) => (
        <ErrorLine key={e} message={e} live />
      ))}
      <ChatDrawer
        open={open}
        onOpen={setOpen}
        count={view.turns.length}
        label="director"
        last={view.turns.length === 0 ? null : <LabLast turns={lastOf(view.turns)} waiting={view.waiting} open={unanswered} onOpen={() => setOpen(true)} />}
        bar={
          <ChatBar
            label="direction"
            value={draft}
            onChange={setDraft}
            onSend={() => say(draft)}
            sending={sending}
            placeholder="less chorus looping"
            maxLength={MAX_DIRECTION}
            presence={view.presence}
            listener="/studio-agent"
            tray={tray}
          />
        }
      >
        <Transcript turns={view.turns} waiting={view.waiting} agent={body} label="the lab's conversation" />
      </ChatDrawer>
    </div>
  );
}
