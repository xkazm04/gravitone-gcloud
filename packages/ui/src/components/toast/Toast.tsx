// The act's receipt (tokens.css `.toast`, shell.js `toast(msg)`): one line, bottom centre.
//
// The text is drawn here; who voices it is the caller's. The app has ONE live-region writer
// (lib/announcer.tsx, "one writer": two regions updated in the same breath drop an utterance), so
// the shell's receipt is spoken through `useAnnounce()` (Providers.tsx) and this element carries
// no role of its own. A surface with no announcer above it (the kit's TrackUndo) passes `live`
// and owns a polite region, always mounted and written into when news arrives. Closed, it holds
// no text, so a screen reader cannot wander into a receipt from three acts ago. Arrival never takes focus, and it ignores the pointer as the
// prototype's did. Timing and the queue are the shell's (wave 3): this is the surface,
// not the scheduler.
//
// An act's receipt may carry its LEDGER chip (Phase 4: every Runs act, launch and re-route): the
// one door from "it happened" to the record of it. The chip alone takes the pointer; the rest of
// the toast still lets presses through to the page beneath.
//
// An act's receipt may also carry ONE act that answers it (spark audio-compose-unify WP3b: a track's Delete is
// undone from its receipt). It takes the pointer as the ledger chip does; the rest still lets presses through.
import { Fragment } from "react";
import { Button } from "../button/Button.tsx";
import { cx } from "../cx.ts";
import { LedgerLink } from "../ledgerlink/LedgerLink.tsx";
import s from "./Toast.module.css";

export type ToastLedger = { readonly href: string; readonly subject: string };
export type ToastAct = { readonly label: string; readonly onPress: () => void; readonly pending?: boolean };

export function Toast({ message, open, ledger, seq, act, live = false }: { readonly live?: boolean; readonly message: string; readonly open: boolean; readonly ledger?: ToastLedger | undefined; readonly seq?: number | undefined; readonly act?: ToastAct | undefined }) {
  return (
    <div className={cx(s.toast, open && s.on)} role={live ? "status" : undefined} aria-live={live ? "polite" : undefined}>
      {/* Keyed by the receipt: identical words twice in a window are not a DOM mutation, a remount is. */}
      <Fragment key={seq}>{open ? message : ""}</Fragment>
      {open && ledger !== undefined && (
        <span className={s.door}>
          <LedgerLink href={ledger.href} subject={ledger.subject} />
        </span>
      )}
      {open && act !== undefined && (
        <span className={s.door}>
          <Button label={act.label} size="sm" tone="cyan" pending={act.pending === true} onPress={act.onPress} />
        </span>
      )}
    </div>
  );
}
