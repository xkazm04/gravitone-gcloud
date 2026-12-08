"use client";

// A NEW GAME, STEP THREE: THE LOOK (spark games S3 WP-L4). After the concept pick and before the room: the art styles
// and HUD styles, the asks for three of each (the agent answers as it does the concepts, over its own door), a sample
// drawn for an art style on a receipt (DRY unless armed live), and the owner's pick of one of each - or neither. The
// room's Look department covers the look from then on.
//
// THE ROOM'S DESK, NOT A SECOND ONE: the state is the room's useLook (every pick written against the stamp read, drawn
// at once, taken back on a refusal), the parts are the room's input bay, channel strips and monitor, laid out by the
// room's desk sheet, and the draws read the look desk this step provides (../[slug]/_look/desk.tsx). The monitor stands
// on what exists (../[slug]/_look/previewScreens.ts, shared with the room). The page re-reads every few seconds while an ask waits or a job runs.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";

import type { RoomView } from "../_port/types.ts";
import { gameHref } from "../_overview/facts.ts";
import type { RoomLive } from "../[slug]/_live/types.ts";
import { AskThree } from "../[slug]/_look/AskThree.tsx";
import { ChannelStrip } from "../[slug]/_look/ChannelStrip.tsx";
import { LookDeskProvider, type LookDesk } from "../[slug]/_look/desk.tsx";
import { hudInForce } from "../[slug]/_look/hud.ts";
import { InputBay } from "../[slug]/_look/InputBay.tsx";
import { BankHead } from "../[slug]/_look/menus/BankHead.tsx";
import { LazyMenuMonitor } from "../[slug]/_look/menus/lazy.tsx";
import { MenuBank } from "../[slug]/_look/menus/MenuBank.tsx";
import { MenuCompare } from "../[slug]/_look/menus/MenuCompare.tsx";
import { menuSource } from "../[slug]/_look/menus/source.ts";
import { useMenus } from "../[slug]/_look/menus/useMenus.ts";
import { Monitor } from "../[slug]/_look/Monitor.tsx";
import { stepScreens } from "../[slug]/_look/previewScreens.ts";
import { shownLook, shownShells, type LookOverlay } from "../[slug]/_look/overlay.ts";
import { moved, styleOf } from "../[slug]/_look/params.ts";
import { useLook } from "../[slug]/_look/useLook.ts";
import { useTarget } from "../[slug]/_player/devices/useTarget.ts";
import type { RoomActs } from "../[slug]/_room/acts.ts";
import { isOpen } from "../[slug]/_room/jobs.ts";
import d from "../[slug]/_look/look.module.css";
import { Steps } from "./Steps.tsx";
import s from "./new.module.css";

export type LookStepActs = Pick<RoomActs, "say" | "pickHud" | "pickArt" | "pickShell" | "readShell" | "saveTweak" | "dropHud" | "askArtSample" | "askOrnaments" | "confirm">;

const REREAD_MS = 4000;
const NO_ROLES = new Map<string, never>();

export function LookStep({ view, live, owner, acts }: { readonly view: RoomView; readonly live: Pick<RoomLive, "jobs" | "answered">; readonly owner?: string; readonly acts: LookStepActs }) {
  const router = useRouter();
  const [overlay, setOverlay] = useState<LookOverlay | null>(null);
  const shown = shownLook(view.look, view.game.updatedAt, overlay);
  const shells = shownShells(view.shells, view.game.updatedAt, overlay);
  const { screens, start, sampled } = useMemo(() => stepScreens(view, shown), [view, shown]);
  const [held, setSel] = useState<string | null>(null);
  const sel = held !== null && screens.has(held) ? held : start;
  const target = useTarget();
  const refresh = router.refresh;
  const locked = owner !== undefined;
  const { state: look, acts: act } = useLook({ view, look: shown, shells, overlay, onOverlay: setOverlay, sel, answered: live.answered, acts, locked, select: setSel, refresh });
  const slug = view.game.slug;
  const menus = useMenus(slug, shells, acts.readShell);
  const source = useMemo(() => menuSource(view, shown), [view, shown]);
  const [comparing, setComparing] = useState(false);
  const desk = useMemo((): LookDesk => ({ slug, locked: owner, jobs: live.jobs, refresh, askArtSample: acts.askArtSample, askOrnaments: acts.askOrnaments, confirm: acts.confirm }), [slug, owner, live.jobs, refresh, acts]);
  const waiting = [...look.asked].some((k) => !look.answered.has(k)) || live.jobs.some((j) => isOpen(j.state));

  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => router.refresh(), REREAD_MS);
    return () => window.clearInterval(t);
  }, [waiting, router]);

  const of = (h: (typeof look.hud)[number]) => styleOf(look.tweaks, h);
  const monitorId = look.preview?.hudId ?? look.pickedHud ?? look.hud[0]?.id;
  const n = Math.max(0, look.hud.findIndex((h) => h.id === monitorId));
  const onAir = look.hud[n];
  const scr = screens.get(sel);
  const l = scr?.lines.find((x) => !x.narrator) ?? scr?.lines[0];
  const lineFeed = { picture: scr?.picture, absent: "not drawn", speaker: l === undefined || l.narrator ? undefined : l.speaker, text: l?.text ?? scr?.happens, ground: "plain" as const };
  const art = look.art.find((a) => a.id === look.pickedArt);
  const hud = look.hud.find((h) => h.id === look.pickedHud);
  const worn = hudInForce(look.hud, look.pickedHud);
  const menu = menus.all.find((m) => m.id === menus.picked);
  const onMenus = menus.bank === "menus";
  const game = { slug, title: view.game.title, side: view.side, elsewhere: "not on this device", ...(owner === undefined ? {} : { locked: owner }) };
  return (
    <main className={s.page} data-step="look">
      <header className={s.head}>
        <h1 className={s.title}>{view.game.title}</h1>
        <span className={s.mono}>{`/games/${slug}`}</span>
        <Steps at="look" owner={owner} />
      </header>
      <LookDeskProvider value={desk}>
        <div className={s.bench}>
          <div className={d.desk}>
            <section className={d.inputs} aria-label="Inputs">
              <header className={d.row}>
                <CapsHeading text="art styles" tally={{ value: look.art.length }} />
                <AskThree what="art" label="three art styles" look={look} locked={locked} onAsk={act.ask} />
              </header>
              <InputBay art={look.art} picked={look.pickedArt} standIn={look.standIn.art} elsewhere={game.elsewhere} disabled={locked} onPatch={(id) => act.pickArt(look.pickedArt === id ? null : id)} />
            </section>
            {look.error !== null && (
              <div className={d.error}>
                <ErrorLine message={look.error} live />
              </div>
            )}
            <section className={d.channels} aria-label={onMenus ? "Menus" : "HUD styles"}>
              <BankHead menus={menus} look={look} locked={locked} onAsk={act.ask} />
              {onMenus ? (
                <MenuBank menus={menus} source={source} hud={worn} disabled={locked} onPick={act.pickMenu} />
              ) : look.hud.length === 0 ? (
                <Empty label="no HUD styles proposed" />
              ) : (
                <ol className={d.strips}>
                  {look.hud.map((h, i) => (
                    <ChannelStrip key={h.id} n={i + 1} hud={h} style={of(h)} tweaks={moved(h, of(h)).size} fixture={look.standIn.hud.includes(h.id)} tunedFrom={h.parent === undefined ? undefined : look.hud.findIndex((x) => x.id === h.parent) + 1 || undefined} armed={look.pickedHud === h.id} disabled={locked} monitored={h.id === onAir?.id} screen={lineFeed} onArm={() => act.pickHud(look.pickedHud === h.id ? null : h.id)} onMonitor={() => act.preview(h.id, sel)} />
                  ))}
                </ol>
              )}
            </section>
            <div className={d.monitor}>
              {onMenus ? (
                <LazyMenuMonitor title={game.title} menus={menus} source={source} hud={worn} device={target.device} safe={target.safe} onCompare={menus.all.length > 2 ? () => setComparing(true) : undefined} />
              ) : (
                <Monitor game={game} screens={screens} roles={NO_ROLES} sel={sel} acts={act} n={n + 1} hud={onAir === undefined ? undefined : of(onAir)} tweaked={false} device={target.device} safe={target.safe} fixture={onAir !== undefined && look.standIn.hud.includes(onAir.id)} undrawnArt={art !== undefined && art.sample === undefined ? art.name : undefined} sampled={sampled} ground="plain" />
              )}
            </div>
          </div>
        </div>
      </LookDeskProvider>
      {comparing && <MenuCompare menus={menus} source={source} hud={worn} device={target.device} disabled={locked} onPick={act.pickMenu} onClose={() => setComparing(false)} />}
      <footer className={s.foot}>
        <Chip label="art" value={art?.name ?? "none"} tone={art === undefined ? "neutral" : "cyan"} casing="lower" />
        <Chip label="HUD" value={hud?.name ?? "none"} tone={hud === undefined ? "neutral" : "cyan"} casing="lower" />
        <Chip label="menus" value={menu?.name ?? "none"} tone={menus.picked === null ? "neutral" : "cyan"} casing="lower" />
        <Button label={art === undefined && hud === undefined && menus.picked === null ? "Skip" : "Continue"} tone="emerald" solid href={gameHref(slug)} />
      </footer>
    </main>
  );
}
