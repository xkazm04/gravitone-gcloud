"use client";

// THE ASK FOR A CASTING ROUND (spark game-engine WP-V2), a direction like the Look's three (../_look/AskThree.tsx): one
// press sends the agent "a casting round for Wren", or "another" once there is one. It carries nothing else: the marks
// and the words on the last round are on the record the agent reads. Badged `asked` until a turn answers it.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { useLive, useRoom } from "./RoomContext.tsx";
import k from "./ask.module.css";

type Sent = { readonly turnId: string; readonly at: string };
/** Each ask's say, by game and words, for the visit: the inspector and the board both draw the same ask. */
const SENT = new Map<string, Sent>();

export const roundWords = (name: string, rounds: number): string => `${rounds === 0 ? "a" : "another"} casting round for ${name}`;

export function AskRound({ name, rounds }: { readonly name: string; readonly rounds: number }) {
  const { m, acts, refresh, locked } = useRoom();
  const { answered, say, waiting } = useLive();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const slug = m.view.game.slug;
  const words = roundWords(name, rounds);
  const key = `${slug}: ${words}`;
  const [, redraw] = useState(0);
  const sent = SENT.get(key);
  const isAnswered = sent !== undefined && answered !== undefined && (sent.turnId === answered.turnId || sent.at < answered.at);
  const isAsked = sent !== undefined || (waiting && say?.text === words);
  const send = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const r = await acts.say({ slug, text: words });
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    SENT.set(key, { turnId: r.value.turnId, at: r.value.at });
    redraw((n) => n + 1);
    refresh();
  };
  return (
    <span className={k.ask}>
      <Button
        label={words}
        size="sm"
        glyph="agent"
        disabled={locked !== undefined}
        pending={busy}
        {...(isAnswered ? { badge: { label: "answered", tone: "emerald" as const } } : isAsked ? { badge: { label: "asked", tone: "cyan" as const } } : {})}
        onPress={() => void send()}
      />
      {error !== undefined && <ErrorLine message={error} live />}
    </span>
  );
}
