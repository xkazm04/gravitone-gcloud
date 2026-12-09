"use client";

// ONE RECEIPT, IN PLACE (spark games S2 WP6a): the press prices the work and launches nothing; the receipt is drawn
// where the press was - the work in its own words, its units, its cost (or `unpriced` with its kind when the price row
// has no rate, never a guessed figure) - and the owner confirms it. DRY unless the owner arms live on the receipt; a live
// confirm is the kernel's arm-live gate, refused in its own words under GRAVITONE_DRY_ONLY. A confirm the server finds
// stale answers the fresh receipt, drawn marked changed, and waits for a second confirm. Launched, the receipt closes
// and the screen, line or role it was for shows its job (./JobMark.tsx).
//
// Two receipts reach it: a game ask (lib/games/jobs.ts, token computed for live whatever mode is confirmed) and a
// casting round (lib/producers/productionVoices.ts, whose token is read per mode, so arming live re-reads it: the
// confirm then confirms what the owner is looking at). The confirm is disarmed synchronously (a ref): a second press
// landing before the re-render cannot launch twice (async-ui-states/action-busy-states). An agent never reaches this:
// it asks through the MCP door and the owner confirms here. What it needs from where it is drawn (a re-read, the lock) is
// its host's (./askHost.tsx): the room's, or the new game's Look step's.
import { useRef, useState } from "react";

import type { Receipt as ReceiptValue } from "@gt/domain/produce";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Unpriced } from "@gt/ui/components/produce/Unpriced.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { GameAsk, RoomActs } from "./acts.ts";
import { useAskHost } from "./askHost.tsx";
import { useRoom } from "./RoomContext.tsx";
import k from "./ask.module.css";

/** A receipt as the room draws it. `token` is what the confirm carries back. */
export type AskView = { readonly token: string; readonly what: string; readonly units: number; readonly unit: string; readonly usd: number | null; readonly unpricedReason?: string };
export type AskConfirmed = { readonly kind: "launched" } | { readonly kind: "stale"; readonly fresh: AskView };

const GAME_UNPRICED = "ElevenLabs credits, read per call";

export const viewOfAsk = (a: GameAsk): AskView => ({ token: a.receiptId, what: a.what, units: a.units, unit: a.producer === "game-art" ? "draws" : "characters", usd: a.usd, ...(a.usd === null ? { unpricedReason: GAME_UNPRICED } : {}) });

/** A kernel receipt as the room draws it. `creditsFallback`: the work is billed in vendor credits read per call, and a
 *  line priced $0 is the option's booking fallback, not a measured price - drawn `unpriced`, as a line receipt is. */
export function viewOfReceipt(r: ReceiptValue, what: string, o: { readonly creditsFallback?: boolean } = {}): AskView {
  const line = r.lines[0];
  const fallback = o.creditsFallback === true && r.lines.every((l) => l.usd === null || l.usd === 0);
  const reason = r.lines.find((l) => l.usd === null)?.unpricedReason ?? (fallback ? GAME_UNPRICED : undefined);
  const usd = fallback || r.totals.unpriced > 0 ? null : r.totals.usd;
  return { token: r.token, what: line === undefined ? what : `${what} · ${line.label}`, units: line?.units ?? 0, unit: "calls", usd, ...(reason === undefined ? {} : { unpricedReason: reason }) };
}

type Reading = { readonly view: AskView; readonly changed: boolean };

export type AskProps = {
  readonly label: string;
  /** Price the work in this mode; launches nothing. */
  readonly price: (live: boolean) => Promise<ActionResult<AskView>>;
  readonly confirm: (view: AskView, live: boolean) => Promise<ActionResult<AskConfirmed>>;
  /** The receipt's token depends on its mode: arming live re-reads it. */
  readonly rereads?: boolean;
  /** The press itself asks for the live work (what a dry round left to record): the receipt opens armed. */
  readonly armed?: boolean;
  readonly tone?: "neutral" | "cyan";
};

export type AskState = {
  readonly reading: Reading | null;
  readonly live: boolean;
  readonly busy: boolean;
  readonly error: string | undefined;
  readonly read: () => void;
  readonly go: (v: AskView) => void;
  readonly arm: (next: boolean) => void;
  readonly close: () => void;
};

/** One receipt's state: read, armed, confirmed. The press and the receipt may be drawn apart (./ScriptLine.tsx). */
export function useAsk({ price, confirm, rereads = false, armed = false }: Pick<AskProps, "price" | "confirm" | "rereads" | "armed">): AskState {
  const { refresh } = useAskHost();
  const [reading, setReading] = useState<Reading | null>(null);
  const [live, setLive] = useState(armed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const inflight = useRef(false);

  async function once(fn: () => Promise<void>): Promise<void> {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const readIn = (mode: boolean): Promise<void> =>
    once(async () => {
      const r = await price(mode);
      if (r.ok) setReading({ view: r.value, changed: false });
      else setError(r.error.error);
    });

  const go = (v: AskView): Promise<void> =>
    once(async () => {
      const r = await confirm(v, live);
      if (!r.ok) return setError(r.error.error);
      if (r.value.kind === "stale") return setReading({ view: r.value.fresh, changed: true });
      setReading(null);
      setLive(armed);
      refresh();
    });

  return {
    reading,
    live,
    busy,
    error,
    read: () => void readIn(live),
    go: (v) => void go(v),
    arm: (next) => {
      setLive(next);
      if (rereads) void readIn(next);
    },
    close: () => setReading(null),
  };
}

/** The press that prices; while a receipt is open it is gone (the receipt holds the acts). */
export function AskPress({ label, state, tone = "neutral" }: { readonly label: string; readonly state: AskState; readonly tone?: "neutral" | "cyan" }) {
  const { locked } = useAskHost();
  if (state.reading !== null) return null;
  return (
    <span className={k.ask}>
      <Button label={label} size="sm" tone={tone} disabled={locked !== undefined} pending={state.busy} onPress={state.read} />
      {state.error !== undefined && <ErrorLine message={state.error} live />}
    </span>
  );
}

export function AskReceipt({ label, state, className }: { readonly label: string; readonly state: AskState; readonly className?: string }) {
  const { reading, live, busy, error } = state;
  if (reading === null) return null;
  const v = reading.view;
  return (
    <div className={`${k.receipt} ${className ?? ""}`} data-role="ask-receipt" role="group" aria-label={`Receipt, ${label}`}>
      <div className={k.what}>{v.what}</div>
      <div className={k.figures}>
        <Tally value={v.units} label={v.unit} />
        {v.usd === null ? <Unpriced reason={v.unpricedReason} hint={false} /> : <Tally value={`$${v.usd.toFixed(2)}`} label="usd" />}
        <Chip label={live ? "live" : "dry"} tone={live ? "amber" : "neutral"} casing="lower" />
        {reading.changed && <Chip label="changed" tone="amber" casing="lower" />}
      </div>
      <div className={k.acts}>
        <Toggle label="live" on={live} onToggle={state.arm} />
        <Button label={live ? "confirm live" : "confirm dry"} size="sm" tone={live ? "amber" : "cyan"} solid pending={busy} onPress={() => state.go(v)} />
        <Button label="close" size="sm" onPress={state.close} />
      </div>
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}

export function Ask({ label, price, confirm, rereads = false, armed = false, tone = "neutral" }: AskProps) {
  const state = useAsk({ price, confirm, rereads, armed });
  return (
    <>
      <AskPress label={label} state={state} tone={tone} />
      <AskReceipt label={label} state={state} />
    </>
  );
}

/** A game ask's price and confirm (pictures, takes): priced by `ask`, confirmed through confirmAsk by its receipt id. */
export function gameAskOf(acts: Pick<RoomActs, "confirm">, ask: () => Promise<ActionResult<GameAsk>>): Pick<AskProps, "price" | "confirm"> {
  return {
    price: async () => {
      const r = await ask();
      return r.ok ? { ok: true, value: viewOfAsk(r.value) } : r;
    },
    confirm: async (v, live) => {
      const r = await acts.confirm({ receiptId: v.token, mode: live ? "live" : "dry" });
      if (!r.ok) return r;
      return { ok: true, value: r.value.kind === "stale" ? { kind: "stale", fresh: viewOfAsk(r.value.fresh) } : { kind: "launched" } };
    },
  };
}

export function GameAskButton({ label, ask }: { readonly label: string; readonly ask: () => Promise<ActionResult<GameAsk>> }) {
  const { acts } = useRoom();
  return <Ask label={label} {...gameAskOf(acts, ask)} />;
}
