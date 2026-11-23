"use client";

// THE AUDIO STUDIO'S HOST PARTS (spark audio-agent-studio, WP1; the dock retired into the conversation shell, spark
// audio-compose-unify S3): the conversation shell - a transcript with a waiting line, the chat bar listening, nobody
// listening, idle and sending, with a tray row, a proposal waiting, answered and failed, dense proposals in a bar (one
// to keep, one picking its options, one kept, then read-only) and the last turn in one line (spark games WP8), the
// drawer closed and open - then
// the transport row idle, playing and failed, and the fader as a level and as a pan. Literal data; nothing here
// sends, fetches or plays.
import { useState } from "react";

import { TransportRow } from "@gt/ui/components/audio/TransportRow.tsx";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { ChatBar } from "@gt/ui/components/conversation/ChatBar.tsx";
import { ChatDrawer } from "@gt/ui/components/conversation/ChatDrawer.tsx";
import { LastTurn } from "@gt/ui/components/conversation/LastTurn.tsx";
import { ProposalFrame } from "@gt/ui/components/conversation/ProposalFrame.tsx";
import { Transcript, type TranscriptTurn } from "@gt/ui/components/conversation/Transcript.tsx";
import { Fader } from "@gt/ui/components/fader/Fader.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import { inert } from "./ContractHooks.tsx";
import { Row, Section, Spec } from "./Spec.tsx";
import k from "./kit.module.css";

const REPLY = "Here is a head-nod beat at 84 bpm in A minor with lo-fi keys. You asked for piano, so I can swap the keys for a felt piano.";
const TURNS: readonly TranscriptTurn[] = [
  { id: "u1", from: "user", text: "a head-nod beat with lo-fi keys" },
  { id: "a1", from: "agent", text: REPLY },
  { id: "u2", from: "user", text: "use the felt piano" },
];
const agent = (t: TranscriptTurn) => <p>{t.text}</p>;

function ConversationSpecimen() {
  const [said, setSaid] = useState("use the felt piano");
  const [open, setOpen] = useState(false);
  const last = TURNS.slice(-1);
  return (
    <>
      <Spec names={["Transcript", "Presence", "ChatBar"]} source="conversation/Transcript.tsx · ChatBar.tsx · Presence.tsx" wide>
        <Row label="waiting">
          <div className={k.grow}>
            <Transcript turns={TURNS} waiting="u2" agent={agent} />
          </div>
        </Row>
        <Row label="listening">
          <div className={k.grow}>
            <ChatBar label="message to the agent" value={said} onChange={setSaid} onSend={() => setSaid("")} placeholder="make the bass softer" presence="listening" />
          </div>
        </Row>
        <Row label="nobody listening">
          <div className={k.grow}>
            <ChatBar label="message to the agent, nobody listening" value="" onChange={inert} onSend={inert} placeholder="make the bass softer" presence="nobody" listener="/studio-agent" />
          </div>
        </Row>
        <Row label="idle">
          <div className={k.grow}>
            <ChatBar label="message to the agent, idle" value="" onChange={inert} onSend={inert} placeholder="direction · s-4" presence="idle" listener="/game-agent" />
          </div>
        </Row>
        <Row label="sending, tray">
          <div className={k.grow}>
            <ChatBar label="message to the agent, sending" value="keep take a" onChange={inert} onSend={inert} sending presence="listening" tray={<Button label="send verdict" size="sm" onPress={inert} />} />
          </div>
        </Row>
      </Spec>
      <Spec names={["ProposalFrame"]} source="conversation/ProposalFrame.tsx" wide>
        <Row label="waiting">
          <ProposalFrame verb="draft" title="Ships · who builds the most" why="the lead changes four times" answered={null} onAccept={inert} onDismiss={inert} />
        </Row>
        <Row label="spends">
          <ProposalFrame verb="moodboard" title="3 concept images · ink wash" spends="ChatGPT seat · 3 image turns" answered={null} onAccept={inert} onDismiss={inert} />
        </Row>
        <Row label="accepted">
          <ProposalFrame verb="draft" title="Ships · who builds the most" answered={{ outcome: "accepted" }} onDismiss={inert} />
        </Row>
        <Row label="failed">
          <ProposalFrame verb="create" title="/reels/ships" answered={{ outcome: "failed", error: "parseIdea: the hook is empty" }} onDismiss={inert} />
        </Row>
        <Row label="dense, in a bar">
          <div className={k.trio}>
            <ProposalFrame verb="branch" title="3 branches from s-4" dense answered={null} onAccept={inert} onDismiss={inert} acceptLabel="Keep" dismissLabel="Remove" />
            <ProposalFrame verb="branch" title="3 branches from s-2" dense answered={null} onDismiss={inert} dismissLabel="Cancel">
              <Toggle label="1" name="option 1: s-9 The bell tower" on onToggle={inert} />
              <Toggle label="2" name="option 2: s-10 Low water" on={false} onToggle={inert} />
              <Toggle label="3" name="option 3: s-11 The ferryman" on onToggle={inert} />
              <Button label="Keep 1 · 3" tone="cyan" solid size="sm" onPress={inert} />
            </ProposalFrame>
            <ProposalFrame verb="branch" title="3 branches from s-1" dense answered={{ outcome: "accepted" }} outcomeLabels={{ accepted: "kept 2" }} onDismiss={inert} />
          </div>
        </Row>
        <Row label="read-only">
          <div className={k.trio}>
            <ProposalFrame verb="branch" title="3 branches from s-4" dense disabled answered={null} onAccept={inert} onDismiss={inert} acceptLabel="Keep" dismissLabel="Remove" />
          </div>
        </Row>
      </Spec>
      <Spec names={["LastTurn"]} source="conversation/LastTurn.tsx" wide>
        <Row label="turn">
          <div className={k.grow}>
            <LastTurn text="Three branches from s-4 are in: the bell tower, low water, the ferryman." waiting={null} />
          </div>
        </Row>
        <Row label="say waits">
          <div className={k.grow}>
            <LastTurn text="Redrew s-2 in the ink wash." waiting="three branches from s-4" />
          </div>
        </Row>
        <Row label="no turns">
          <LastTurn text={null} waiting={null} />
        </Row>
      </Spec>
      <Spec names={["ChatDrawer"]} source="conversation/ChatDrawer.tsx" wide>
        <Row label={open ? "open" : "closed"}>
          <div className={k.grow}>
            <ChatDrawer
              open={open}
              onOpen={setOpen}
              count={TURNS.length}
              last={<Transcript turns={last} waiting="u2" agent={agent} />}
              bar={<ChatBar label="message to the song lab agent" value="" onChange={inert} onSend={inert} placeholder="seed a bracket of eight" presence="listening" />}
            >
              <Transcript turns={TURNS} waiting="u2" agent={agent} />
            </ChatDrawer>
          </div>
        </Row>
      </Spec>
    </>
  );
}

function TransportSpecimen() {
  const [at, setAt] = useState(9);
  const [db, setDb] = useState(-6);
  const [pan, setPan] = useState(0.4);
  return (
    <Spec names={["TransportRow", "Fader"]} source="audio/TransportRow.tsx · audio/useMix.ts · audio/mix.ts · fader/Fader.tsx" wide>
      <Row label="idle">
        <TransportRow name="the bed" state="idle" clock={0} duration={null} onToggle={inert} onSeek={inert} onStop={inert} />
      </Row>
      <Row label="playing">
        <TransportRow name="every part of Quiet Horizon Bed" state="playing" clock={at} duration={22} onToggle={inert} onSeek={setAt} onStop={inert} />
      </Row>
      <Row label="failed">
        <TransportRow name="smooth bass alone" state="idle" clock={0} duration={null} failed="the server answered 404 · /api/sound/takes/audition/file" onToggle={inert} onSeek={inert} onStop={inert} />
      </Row>
      <Row label="level">
        <Fader label="bass level" value={db} min={-60} max={12} step={1} onChange={setDb} valueText={`${db} dB`} />
      </Row>
      <Row label="pan">
        <Fader label="echo tune pan" value={pan} min={-1} max={1} step={0.1} onChange={(v) => setPan(Math.round(v * 10) / 10)} valueText={pan === 0 ? "centre" : `${Math.abs(pan * 100).toFixed(0)}% ${pan < 0 ? "left" : "right"}`} centred />
      </Row>
    </Spec>
  );
}

export function StudioSection() {
  return (
    <Section id="studio">
      <ConversationSpecimen />
      <TransportSpecimen />
    </Section>
  );
}
