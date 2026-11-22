"use client";

// THE CANVAS CONVERSATION (spark canvas-agent): the right-hand column of turns (./Column.tsx) and the composer row
// along the bottom - the line in, whoever is listening, and the compact level ladder at its right end before the
// minimap. One thread client (./useThread.ts) feeds both. The row rises over a desk with the minimap; typing in it
// never fires a map key (the textarea is an editable target, and Esc leaves it through `leave-field`).

import { useState } from "react";

import { Composer } from "@gt/ui/components/composer/Composer.tsx";

import { Presence } from "../../../../../_chat/Presence.tsx";
import { useCanvas } from "../../useCanvas.ts";
import { Ladder } from "../Docks.tsx";
import { Column } from "./Column.tsx";
import { rowBox } from "./layout.ts";
import { useThread, type ChatActs, type ChatSource } from "./useThread.ts";
import c from "./chat.module.css";

export type { ChatActs, ChatSource };

export function Chat({ source, acts }: { readonly source: ChatSource; readonly acts: ChatActs }) {
  const st = useCanvas();
  const thread = useThread(st, source, acts);
  const [draft, setDraft] = useState("");
  const send = async (): Promise<void> => {
    if (await thread.send(draft)) setDraft("");
  };
  return (
    <>
      <Column st={st} thread={thread} />
      <div className={c.row} style={rowBox(st)} data-role="composer-row">
        <div className={c.line}>
          <Composer label="Message to the canvas agent" value={draft} onChange={setDraft} onSend={() => void send()} sending={thread.sending} placeholder="why is kids / comedy drying up" {...(thread.presence === null ? {} : { lead: <Presence presence={thread.presence} /> })} />
        </div>
        <Ladder />
      </div>
    </>
  );
}
