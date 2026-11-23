"use client";

// A DIRECTION FOR THE AGENT, IN ONE PRESS (spark games S2 WP6a): "three branches from s-41", "redraw s-41" - the owner's
// words go to the relay as a `games.say` with the screen in hand as its focus, and the agent (/game-agent over the MCP
// door) does the work and answers with a turn; the app never calls a model. And the read-only mark: on a game another
// device owns, every act is off and the device is named.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { useRoom } from "./RoomContext.tsx";
import k from "./ask.module.css";

export function Direct({ words, focus }: { readonly words: string; readonly focus: string }) {
  const { m, acts, refresh, locked } = useRoom();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const send = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const r = await acts.say({ slug: m.view.game.slug, text: words, focus });
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    setSent(true);
    refresh();
  };
  return (
    <span className={k.ask}>
      <Button label={words} size="sm" disabled={locked !== undefined} pending={busy} glyph="agent" {...(sent ? { badge: { label: "sent", tone: "emerald" as const } } : {})} onPress={() => void send()} />
      {error !== undefined && <ErrorLine message={error} live />}
    </span>
  );
}

export function Locked() {
  const { locked } = useRoom();
  if (locked === undefined) return null;
  return <Chip label={`read-only · ${locked}`} tone="violet" casing="lower" name={`read-only here: the device ${locked} owns this game`} />;
}
