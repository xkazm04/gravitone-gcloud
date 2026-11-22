"use client";

// THE STUDIO'S LINE IN (spark audio-compose-unify S3; it retired @gt/ui dock/Dock.tsx): the conversation shell's
// ChatBar - who is listening as its lead, the Suno verdict bar as its tray while a prompt is on screen, the Composer
// (Enter sends) - under the room's one plain notice and the door's dropped-piece disclosure (the agent's error,
// verbatim: what it sent that could not be shown, and why). It holds the draft; the send is the room's.
//
// The agent's last words stand over the line only where the answer cards are not drawn (`reply`): the overview and the
// cover and hunt starts put their own desk in the cards' place, and packaging folds the cards away. In compose the
// newest card already says them (../_view/Card.tsx), so a second copy here was noise and is not drawn.
//
// It marks itself `data-dock`: the toast rises above `--h-dock` on a page holding one (toast/Toast.module.css), and
// the packaging fold keeps it while it folds the rest of the host away (../_package/dock/dock.module.css).
import { useState } from "react";

import type { StudioDropped } from "@gt/domain/audio.studio";
import { ChatBar } from "@gt/ui/components/conversation/ChatBar.tsx";
import { canSendIn, droppedWords, type DockState } from "@gt/ui/components/dock/dock.ts";
import { VerdictBar, type VerdictSend } from "@gt/ui/components/suno/VerdictBar.tsx";

import type { UserAsk } from "./turns.ts";
import type { SunoHost } from "./types.ts";
import b from "./bar.module.css";

/** Where Suno's sign-in starts (app/api/suno/connect/route.ts): a navigation, so the not-connected chip is a link. */
export const SUNO_CONNECT_HREF = "/api/suno/connect";

export type ComposeBarProps = {
  readonly state: DockState;
  /** Whether the outside agent is listening (the scripted sessions always are). */
  readonly presence: "listening" | "nobody";
  /** The agent's last words, where no card shows them; null otherwise. */
  readonly reply: string | null;
  /** The room's one plain line ("That was not sent: ..."); null when none. */
  readonly notice: string | null;
  /** What the door dropped from the visible turn. */
  readonly dropped: readonly StudioDropped[];
  /** The room's send; resolves true when it went (the draft then clears). */
  readonly send: (ask: UserAsk) => Promise<boolean>;
  /** Once a message went (the overview moves into compose with it). */
  readonly afterSend?: () => void;
  /** The newest Suno prompt version shown (./suno.ts); the verdict tray is drawn while there is one. */
  readonly prompt: string | null;
  readonly suno: Pick<SunoHost, "connection" | "library" | "pull" | "sendVerdict">;
};

export function ComposeBar({ state, presence, reply, notice, dropped, send, afterSend, prompt, suno }: ComposeBarProps) {
  const [draft, setDraft] = useState("");
  const words = droppedWords(dropped);
  const offline = state === "offline";
  const say = (): void => {
    void send({ text: draft }).then((went) => {
      if (!went) return;
      setDraft("");
      afterSend?.();
    });
  };
  // Every refusal is already the room's notice: the upload's and the send's own.
  const verdict = async (v: VerdictSend): Promise<string | null> => {
    const refused = await suno.sendVerdict(v);
    if (refused === null) setDraft("");
    return refused;
  };
  const tray =
    prompt === null ? undefined : (
      <VerdictBar
        key={prompt}
        promptId={prompt}
        text={draft}
        disabled={!canSendIn(state)}
        onSend={verdict}
        suno={{ connection: suno.connection, connectHref: SUNO_CONNECT_HREF, library: suno.library, pull: (clipId: string, clip?: "a" | "b", confirm?: boolean) => suno.pull(clipId, prompt, clip, confirm) }}
      />
    );
  return (
    <section className={b.dock} data-dock={state} aria-label="talk to the studio">
      {reply !== null && (
        <p className={b.reply} aria-live="polite">
          {reply}
        </p>
      )}
      {notice !== null && <p className={b.notice}>{notice}</p>}
      {words !== null && (
        <details className={b.dropped}>
          <summary>{words.summary}</summary>
          <ul>
            {words.rows.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      )}
      <ChatBar
        label="your message to the studio"
        value={draft}
        onChange={setDraft}
        onSend={say}
        sending={state === "thinking"}
        disabled={offline}
        placeholder={offline ? "nobody is listening" : "make the bass softer"}
        maxLength={400}
        presence={offline ? "nobody" : presence}
        {...(state === "waiting" ? { listener: "/studio-agent" } : {})}
        {...(tray === undefined ? {} : { tray })}
      />
    </section>
  );
}
