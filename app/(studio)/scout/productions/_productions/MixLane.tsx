"use client";

// THE MIX LANE (spark audio-control WP3): a /scout production's sound, editable in the final-cut panel. The plan is read
// through the port (resolveMixPlan: every automatic value resolved, every override beside it); each control writes a
// MixPatch, drawn at once and sent after 400 ms of quiet as one merged write, the answer the plan resolved again. A
// refusal puts back the last plan the server answered and shows the door's sentence verbatim. `Render mix` is the cut
// launch's own receipt-then-confirm flow, over a lay-only remix of the latest non-dry cut's picture.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ProductionId } from "@gt/domain/production";
import type { MixPatch, MixPlan } from "@gt/domain/production.mix";
import type { Receipt as ReceiptValue, ReceiptMode } from "@gt/domain/produce";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { ProductionEntry, ProductionsPort, ProductionsView, RemixLaunchInput } from "../_port/contract.ts";
import type { SfxList } from "./MixLaneBus.tsx";
import { MixDesk, type DeskActs } from "./MixLaneDesk.tsx";
import { applyPatch, isEmptyPatch, laneMode, mergePatch, resetClip, rulerLength, setClip, takeStrip } from "./MixLaneModel.ts";
import { useMixPreview } from "./useMixPreview.ts";

const QUIET_MS = 400;

export function MixLane({ entry, port, onView }: { readonly entry: ProductionEntry; readonly port: ProductionsPort; readonly onView: (v: ProductionsView) => void }) {
  const p = entry.production;
  const id = p.id as ProductionId;
  const [plan, setPlan] = useState<MixPlan | undefined>();
  const [readError, setReadError] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [sfx, setSfx] = useState<SfxList>();
  const [playhead, setPlayhead] = useState(0);
  const [mode, setMode] = useState<ReceiptMode>("dry");
  const [launching, setLaunching] = useState<{ readonly input: RemixLaunchInput; readonly receipt: ReceiptValue } | undefined>();
  const [ceiling, setCeiling] = useState("");
  const [busy, setBusy] = useState(false);
  const confirmed = useRef<MixPlan | undefined>(undefined);
  const pending = useRef<MixPatch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writes = useRef(0);
  const video = useRef<HTMLVideoElement>(null);
  const cutKey = `${p.cut?.id ?? ""}:${p.cut?.state ?? ""}`;

  // The plan, read again whenever the cut moves (a remix launched, landed, or superseded the cut on the Board).
  useEffect(() => {
    let live = true;
    void port.mixPlan({ id }).then((r) => {
      if (!live) return;
      if (!r.ok) {
        setReadError(r.error.error);
        return;
      }
      confirmed.current = r.value;
      setPlan(r.value);
      setReadError(undefined);
    });
    return () => {
      live = false;
    };
  }, [port, id, cutKey]);

  useEffect(() => {
    let live = true;
    void port.sfxCandidates().then((r) => {
      if (live) setSfx(r.ok ? r.value : r.error.error);
    });
    return () => {
      live = false;
    };
  }, [port]);

  const answered = useCallback((r: Awaited<ReturnType<ProductionsPort["mixSet"]>>, mine: number): void => {
    if (r.ok) {
      confirmed.current = r.value;
      if (mine === writes.current && isEmptyPatch(pending.current)) setPlan(r.value);
      setError(undefined);
      return;
    }
    pending.current = {};
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setPlan(confirmed.current);
    setError(r.error.error);
  }, []);

  const flush = useCallback((): void => {
    timer.current = null;
    const patch = pending.current;
    pending.current = {};
    if (isEmptyPatch(patch)) return;
    const mine = ++writes.current;
    void port.mixSet({ id, patch }).then((r) => answered(r, mine));
  }, [port, id, answered]);

  // A write still waiting on its quiet goes out when the lane leaves the screen.
  useEffect(
    () => () => {
      if (timer.current === null) return;
      clearTimeout(timer.current);
      flush();
    },
    [flush],
  );

  const write = (patch: MixPatch | undefined): void => {
    if (patch === undefined) return;
    setPlan((cur) => (cur === undefined ? cur : applyPatch(cur, patch)));
    pending.current = mergePatch(pending.current, patch);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(flush, QUIET_MS);
  };

  const usable = useMemo(() => p.takes.filter((t) => t.state === "ready" && t.dry !== true && t.provenAt !== undefined).map((t) => t.id), [p.takes]);
  const strip = useMemo(() => takeStrip(p.takes, p.cut, usable), [p.takes, p.cut, usable]);
  const len = plan === undefined ? 1 : rulerLength(plan, strip);
  const preview = useMixPreview(plan, len, () => video.current);
  const playing = preview.state === "playing";
  const at = playing ? preview.clock : playhead;

  if (plan === undefined) {
    return readError === undefined ? null : (
      <div data-mix-lane="unread">
        <CapsHeading text="mix" variant="section" />
        <ErrorLine message={readError} />
      </div>
    );
  }

  const moveHead = (sec: number): void => {
    setPlayhead(sec);
    if (playing) preview.play(sec);
    else if (video.current !== null) video.current.currentTime = sec;
  };

  const ask = async (input: RemixLaunchInput): Promise<void> => {
    setBusy(true);
    setError(undefined);
    const r = await port.remixLaunch(input);
    setBusy(false);
    if (!r.ok) {
      setError(r.error.error);
      return;
    }
    onView(r.value.view);
    setLaunching(r.value.launch.kind === "launched" ? undefined : { input, receipt: r.value.launch.receipt });
  };

  const acts: DeskActs = {
    set: (clipId, values) => write(setClip(plan, clipId, values)),
    reset: (clipId, keys) => write(resetClip(clipId, keys)),
    remove: (clipId) => write({ remove: [clipId] }),
    solo: preview.setSolo,
    playhead: moveHead,
    setBus: (bus) => write({ bus }),
    resetBus: (key) => write({ resetBus: [key] }),
    place: (takeId) => {
      setError(undefined);
      void port.sfxPlace({ id, takeId, startS: Math.round(at * 100) / 100 }).then((r) => {
        if (!r.ok) {
          setError(r.error.error);
          return;
        }
        confirmed.current = r.value;
        if (isEmptyPatch(pending.current)) setPlan(r.value);
      });
    },
  };

  return (
    <MixDesk
      plan={plan}
      strip={strip}
      mode={laneMode(p.stage, p.cut, plan)}
      len={len}
      playhead={at}
      solo={preview.solo}
      sfx={sfx}
      video={video}
      acts={acts}
      transport={{ state: preview.state, clock: at, failed: preview.failed, onToggle: () => (preview.state === "idle" ? preview.play(playhead) : preview.stop()), onSeek: moveHead, onStop: preview.stop }}
      render={{ mode, onMode: setMode, busy, ceiling, onCeiling: setCeiling, onRender: () => void ask({ id, mode }), onConfirm: () => launching !== undefined && void ask({ ...launching.input, token: launching.receipt.token }), onBack: () => setLaunching(undefined), ...(launching === undefined ? {} : { launching: launching.receipt }) }}
      {...(error === undefined ? {} : { error })}
    />
  );
}
