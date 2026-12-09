"use client";

// THE PIN'S FEW WORDS (tiger C1): the pin key pressed in play on a choice, a line or the screen opens this line under the
// hardware. The words go to the agent as a say with the walk to the spot (lib/games/pin.ts), and the walk is kept as a pin that
// fails until the story is fixed. The line is the @gt/ui ChatBar the room's agent bar uses; nobody's presence is drawn, since
// the player does not read it. Escape shuts the line and leaves the player where it stands.
import { useEffect, useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ChatBar } from "@gt/ui/components/conversation/ChatBar.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { PIN_NOTE_MAX } from "@gt/domain/game";
import type { SayWalk } from "@gt/domain/game.schema";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { PinDone } from "../../../../../lib/games/pin.ts";
import type { TrackDone } from "../_actions/inputs.ts";
import type { KeepWalkAtInput, PinActInput } from "../_actions/pinInputs.ts";
import s from "./pin.module.css";

type Act<I, T> = (input: I) => Promise<ActionResult<T>>;

/** The pin's acts (../_actions/pin.ts), handed down by the room as its other acts are. */
export type PinActs = { readonly pin: Act<PinActInput, PinDone>; readonly keepAt: Act<KeepWalkAtInput, TrackDone> };

/** Where the key was pressed: the screen, what was pressed there, and the walk to it; no walk where no player stands. */
export type PinAt = { readonly focus: string; readonly walk?: SayWalk; readonly choice?: string; readonly line?: string };

export function PinBar({ slug, at, pin, readOnly, onClose, onPinned }: { readonly slug: string; readonly at: PinAt; readonly pin: PinActs["pin"] | undefined; readonly readOnly: boolean; readonly onClose: () => void; readonly onPinned: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<PinDone>();
  const [error, setError] = useState<string>();
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => area.current?.focus({ preventScroll: true }), []);
  const what = at.choice ?? at.line;
  const send = async (): Promise<void> => {
    const t = text.trim();
    if (busy || t === "" || pin === undefined) return;
    setBusy(true);
    setError(undefined);
    const r = await pin({ slug, text: t, focus: at.focus, ...(at.walk === undefined ? {} : { walk: at.walk }) });
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    setDone(r.value);
    setText("");
    onPinned();
  };
  const tray = (
    <span className={s.tray}>
      <Chip label="pin" tone="violet" dot casing="lower" />
      <Chip label={what === undefined ? at.focus : `${at.focus} · ${what}`} casing="lower" />
      {at.walk === undefined ? <Chip label="no walk" tone="amber" casing="lower" /> : <Chip label={`${at.walk.picks.length} picks`} casing="lower" />}
      {at.walk?.fails !== undefined && <Chip label={`${at.walk.fails.length} failed`} tone="amber" ghost casing="lower" />}
      {done?.kept !== undefined && <Chip label={`kept ${done.kept}`} tone="emerald" casing="lower" />}
      {done !== undefined && done.kept === undefined && done.keepRefused === undefined && <Chip label="said" tone="emerald" casing="lower" />}
      <span className={s.close}>
        <Button label="close" size="sm" onPress={onClose} />
      </span>
    </span>
  );
  return (
    <div
      className={s.pin}
      data-role="pin"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <ChatBar
        label="Pin note"
        value={text}
        onChange={setText}
        onSend={() => void send()}
        sending={busy}
        disabled={pin === undefined || readOnly}
        placeholder={`note · ${what ?? at.focus}`}
        maxLength={PIN_NOTE_MAX}
        areaRef={area}
        presence={null}
        tray={tray}
      />
      {(error ?? done?.keepRefused) !== undefined && <ErrorLine message={error ?? done?.keepRefused ?? ""} live />}
    </div>
  );
}
