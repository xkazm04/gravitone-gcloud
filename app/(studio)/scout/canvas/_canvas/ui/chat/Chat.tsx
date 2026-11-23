"use client";

// THE CANVAS CONVERSATION (spark canvas-agent): the right-hand column of turns (./Column.tsx) and the composer row
// along the bottom - the line in, whoever is listening, and the compact level ladder at its right end before the
// minimap; the line in is the @gt/ui conversation shell's ChatBar (spark audio-compose-unify S3 WP7c), the pill and
// the ladder are the map's. One thread client (./useThread.ts) feeds both. The row rises over a desk with the
// minimap; typing in it never fires a map key (the textarea is an editable target, and Esc leaves it through
// `leave-field`).

import { useState } from "react";

import { ChatBar } from "@gt/ui/components/conversation/ChatBar.tsx";

import { useCanvas } from "../../useCanvas.ts";
import { Ladder } from "../Docks.tsx";
import { Column } from "./Column.tsx";
import { rowBox } from "./layout.ts";
import { useThread, type ChatActs, type ChatSource } from "./useThread.ts";
import c from "./chat.module.css";

export type { ChatActs, ChatSource };

/** The skill that answers here (.claude/skills/canvas-agent). */
export const CANVAS_LISTENER = "/canvas-agent";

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
      <div className={c.row} style={rowBox(st)}>
        <div className={c.line}>
          <ChatBar label="Message to the canvas agent" value={draft} onChange={setDraft} onSend={() => void send()} sending={thread.sending} placeholder="why is kids / comedy drying up" presence={thread.presence} listener={CANVAS_LISTENER} />
        </div>
        <Ladder />
      </div>
    </>
  );
}
