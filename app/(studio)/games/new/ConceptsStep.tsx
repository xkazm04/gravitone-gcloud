"use client";

// A NEW GAME, STEP TWO: the agent's three concepts and the owner's pick. The owner directs the agent in words (games.say
// over the relay, lib/games/relay.ts; the agent answers with games.turn and writes the concepts over its own door), and
// picks one concept - the game's room takes over from there. While no concept is written the three slots wait and the
// page reads the game again every few seconds, so the agent's concepts land without a reload.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { TextArea } from "@gt/ui/components/field/Field.tsx";

import type { GameConcept } from "@gt/domain/game";

import type { ActionResult } from "../../../_server/actionCore.ts";
import type { PickInput } from "./actions.ts";
import { ConceptCard, ConceptSlots } from "./ConceptCards.tsx";
import s from "./new.module.css";

export type ThreadRow = { readonly who: "you" | "agent"; readonly id: string; readonly text: string; readonly at: string };

type Say = (input: { readonly slug: string; readonly text: string }) => Promise<ActionResult<unknown>>;
type Pick = (input: PickInput) => Promise<ActionResult<{ readonly slug: string }>>;

const REREAD_MS = 4000;
const hhmm = (iso: string): string => iso.slice(11, 16);

export function ConceptsStep({ slug, title, concepts, thread, owner, say, pick }: { readonly slug: string; readonly title: string; readonly concepts: readonly GameConcept[]; readonly thread: readonly ThreadRow[]; readonly owner?: string; readonly say: Say; readonly pick: Pick }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const waiting = concepts.length === 0;

  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => router.refresh(), REREAD_MS);
    return () => window.clearInterval(t);
  }, [waiting, router]);

  async function send(): Promise<void> {
    if (busy !== null || text.trim() === "") return;
    setBusy("say");
    setError(undefined);
    try {
      const r = await say({ slug, text });
      if (!r.ok) setError(r.error.error);
      else {
        setText("");
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  async function choose(conceptId: string): Promise<void> {
    if (busy !== null) return;
    setBusy(conceptId);
    setError(undefined);
    try {
      const r = await pick({ slug, conceptId });
      if (!r.ok) setError(r.error.error);
      else router.push(`/games/${encodeURIComponent(r.value.slug)}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <h1 className={s.title}>{title}</h1>
        <span className={s.mono}>{`/games/${slug}`}</span>
        <span className={s.steps} aria-label="step 2 of 2">
          <Chip label="title" tone="emerald" casing="lower" />
          <Chip label="three concepts" tone="cyan" casing="lower" dot />
          <Chip label="the room" ghost casing="lower" />
          {owner !== undefined && <Chip label="on" value={owner} tone="violet" casing="lower" name={`owned by ${owner}, read-only`} />}
        </span>
      </header>
      {waiting ? (
        <ConceptSlots waiting />
      ) : (
        <ol className={s.cards} aria-label="Concepts">
          {concepts.map((c, i) => (
            <ConceptCard key={c.id} c={c} i={i} act={<Button label={`Pick ${c.title}`} tone="emerald" solid={i === 0} pending={busy === c.id} disabled={owner !== undefined || (busy !== null && busy !== c.id)} onPress={() => void choose(c.id)} />} />
          ))}
        </ol>
      )}
      {error !== undefined && <ErrorLine message={error} live />}
      <section className={s.talk} aria-label="Direction">
        <form
          className={s.composer}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <TextArea label={waiting ? "direction for the three concepts" : "direction for three more concepts"} value={text} onChange={setText} maxLength={2000} rows={3} placeholder="Noir in a port city run by rented robots; one ending earned by trust, the rest by cost" disabled={owner !== undefined} />
          <Button label="Send" solid pending={busy === "say"} disabled={owner !== undefined || text.trim() === ""} submit />
        </form>
        {thread.length > 0 && (
          <ol className={s.thread}>
            {thread.map((t) => (
              <li key={t.id} className={s.turn} data-who={t.who}>
                <span className={s.turnWho}>{t.who}</span>
                <span className={s.turnText}>{t.text}</span>
                <span className={s.turnAt}>{hhmm(t.at)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
