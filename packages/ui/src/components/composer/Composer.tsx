// THE COMPOSER - one message to an agent, in a line that grows (spark canvas-agent). A textarea and Send: Enter
// sends, Shift+Enter is a newline, an IME's Enter composes and never sends, and while a send is in flight the line is
// read-only and Send is off. The composer sends nothing itself: `onSend` is the page's. It is the generic sibling
// of dock/Dock.tsx, which carries the audio studio's reply line, dropped-turn disclosure and verdict tray; a page
// that needs only the line in uses this one.
//
// The textarea is an editable target, so the page's keymap never fires a map key while the person types in it
// (keymap/target.ts EDITABLE); Esc leaving the field is the page's `leave-field` row.
import type { KeyboardEvent, ReactNode, Ref } from "react";

import { Button } from "../button/Button.tsx";
import { TextArea } from "../field/Field.tsx";
import s from "./Composer.module.css";

export type ComposerProps = {
  /** The line's accessible name (a placeholder is not a name). */
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSend: () => void;
  /** A send is in flight: the line is read-only and Send is off. */
  readonly sending?: boolean;
  /** Nobody can be sent to: the same, without the busy mark. */
  readonly disabled?: boolean;
  /** An example of what is written here, never an instruction. */
  readonly placeholder?: string;
  readonly maxLength?: number;
  readonly areaRef?: Ref<HTMLTextAreaElement>;
  /** What stands before the line inside the capsule (a presence chip). */
  readonly lead?: ReactNode;
};

/** Whether a key press sends: Enter alone, outside an IME composition. */
export const sendsOn = (e: Pick<KeyboardEvent, "key" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey"> & { readonly nativeEvent?: { readonly isComposing?: boolean } }): boolean =>
  e.key === "Enter" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && e.nativeEvent?.isComposing !== true;

export function Composer({ label, value, onChange, onSend, sending = false, disabled = false, placeholder, maxLength = 2000, areaRef, lead }: ComposerProps) {
  const off = sending || disabled;
  const canSend = !off && value.trim() !== "";
  return (
    <form
      className={s.composer}
      data-composer={sending ? "sending" : disabled ? "off" : "ready"}
      aria-busy={sending || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        if (canSend) onSend();
      }}
    >
      {lead !== undefined && <span className={s.lead}>{lead}</span>}
      <TextArea
        skin={`${s.line}`}
        label={label}
        value={value}
        onChange={onChange}
        rows={1}
        maxLength={maxLength}
        disabled={off}
        {...(placeholder === undefined ? {} : { placeholder })}
        {...(areaRef === undefined ? {} : { areaRef })}
        onKeyDown={(e) => {
          if (!sendsOn(e)) return;
          e.preventDefault();
          if (canSend) onSend();
        }}
      />
      <Button label="Send" tone="cyan" solid submit size="sm" disabled={!canSend} pending={sending} />
    </form>
  );
}
