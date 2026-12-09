"use client";

// THE PRODUCTION PAGE - the third level, opened on a click or Enter (the owner's third reason: "modal on third level
// on click is well formatted to work with and sized"). It covers the room and leaves the spine and the column in
// sight, as the winner drew it (room.css 351-417): a bar with the crumbs, the path walked and the way back; then two
// columns - the picture with its variant slots and what it was drawn against, what happens - beside the title, the
// cast, the script with a take slot per line, the choices with their gates, writes and target pictures, and the
// screens leading in. A choice walks the page on to its screen; the path is kept, so back walks it home.
//
// It is a `sheet` layer in the keymap's sense (keys resolve in `gamepage`, Escape closes it), drawn over the room
// rather than @gt/ui's LevelSheet, whose frame (an inset, rounded, scrimmed panel from the spine's edge) is not the
// one the owner chose: the winner's page fills the room exactly.
import { useEffect, useRef } from "react";

import { useEar } from "@gt/ui/components/audio/useEar.ts";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Crumbs } from "@gt/ui/components/crumbs/Crumbs.tsx";
import kc from "@gt/ui/components/keycaps/Keycaps.module.css";
import { useKeys } from "@gt/ui/keymap/dispatch";
import { useLayer } from "@gt/ui/layers/useLayer";
import { isCast, NARRATOR } from "@gt/domain/game";

import { Arrival, DrawnAgainst, EndingBanner, Face, FromList, Picture, SectionLabel, Tag, WayRows } from "./Parts.tsx";
import { Direct, Locked } from "./Direct.tsx";
import { ScriptLine } from "./ScriptLine.tsx";
import { MoreVariants, VariantSlots } from "./Variants.tsx";
import { StagingLine } from "./StagingLine.tsx";
import { speakersOf, waysHead, waysOf } from "./model.ts";
import { useRoom } from "./RoomContext.tsx";
import { backAction } from "./state.ts";
import { roman } from "./words.ts";
import pg from "./page.module.css";

export function ProductionPage({ onAct }: { readonly onAct: (act: number) => void }) {
  const { m, s, dispatch, picture } = useRoom();
  const ear = useEar();
  const panel = useRef<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const close = (): void => dispatch({ type: "close" });
  useLayer(true, { kind: "sheet", mode: "gamepage", panelRef: panel, onClose: close });
  const id = s.sel;
  const sc = m.screen.get(id);
  const back = (): void => {
    const a = backAction(s, m.inbound.get(id)?.[0]?.from);
    if (a !== null) dispatch(a);
  };
  useKeys("gamepage", {
    back,
    stage: () => dispatch({ type: "desk", open: true }),
    rules: () => dispatch({ type: "rules", open: true }),
    first: () => {
      const c = sc === undefined ? undefined : waysOf(sc)[0];
      if (c === undefined) return false;
      dispatch({ type: "go", id: c.to });
    },
    choose: ({ index }) => {
      const c = sc?.choices[index];
      if (c === undefined) return false;
      dispatch({ type: "go", id: c.to });
    },
  });
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [id]);
  if (sc === undefined) return null;
  const rs = m.room.get(id);
  const act = rs?.act ?? 1;
  const actRec = m.view.acts.find((a) => a.act === act);
  const speakers = speakersOf(sc);
  const cast = [...new Set([...sc.roleIds, ...speakers.filter((r) => r !== NARRATOR)])];
  const narrates = speakers.includes(NARRATOR);
  const ins = m.inbound.get(id) ?? [];
  const from = Math.max(0, s.hpos - 9);
  const go = (to: string): void => dispatch({ type: "go", id: to });
  const takes = sc.lines.reduce((a, l) => a + l.takes.length, 0);
  const voiceOf = (r: string): boolean => m.view.speakers.find((v) => v.id === r)?.cast === true || m.view.game.roles.some((x) => x.id === r && isCast(x));
  return (
    <section ref={panel} className={pg.page} data-role="production-page" role="dialog" aria-modal="true" aria-label={`Production page, ${id} ${sc.title}`} tabIndex={-1}>
      <div className={pg.bar} data-role="page-bar">
        <Crumbs
          trail={[
            { label: m.view.game.title, onPress: close },
            {
              label: `Act ${roman(act)}`,
              onPress: () => {
                close();
                onAct(act);
              },
            },
          ]}
          here={`${id} ${sc.title}`}
        />
        <div className={pg.trail} aria-label="Path so far">
          <span className={pg.trailCount}>{s.hpos + 1} on the path</span>
          {s.hist.slice(from, s.hpos + 1).map((h, k) => (
            <button key={`${from + k}:${h}`} type="button" className={pg.trailStep} aria-current={from + k === s.hpos ? "step" : undefined} aria-label={`${h} ${m.screen.get(h)?.title ?? ""}`} onClick={() => dispatch({ type: "trail", at: from + k })}>
              <Picture pic={picture(h)} width={320} alt="" />
            </button>
          ))}
        </div>
        <div className={pg.nav}>
          <Button label="back" size="sm" shortcut={{ mode: "gamepage", verb: "back" }} onPress={back} disabled={s.hpos <= 0 && ins.length === 0} />
          <span className={pg.close}>
            <kbd className={kc.cap}>Esc</kbd>
            <Button label="room" size="sm" onPress={close} />
          </span>
        </div>
      </div>
      <div ref={body} className={pg.body}>
        <div className={pg.grid} key={id}>
          <div className={pg.left}>
            <div className={pg.hero} data-role="page-hero">
              <Picture pic={picture(id)} width={1280} alt={sc.title} note lazy={false} className={pg.heroPic} />
              <span className={pg.heroTags}>
                <Tag>{id}</Tag>
                {rs?.picture !== undefined && <Tag>{`variant ${(rs.variants.findIndex((v) => v.id === rs.picture?.variantId) ?? 0) + 1}${rs.picked === undefined ? "" : " · picked"}`}</Tag>}
                {sc.ending !== undefined && <Tag kind={sc.ending.kind}>{`${sc.ending.kind} ending`}</Tag>}
              </span>
            </div>
            <div className={pg.slate}>
              <span>
                ACT <b>{roman(act)}</b>
              </span>
              <span>
                SCREEN <b>{id}</b>
              </span>
              <span>
                BEAT <b>{(m.beat.get(id) ?? 0) + 1}</b> of {m.maxBeat + 1}
              </span>
              <span>
                LOCATION <b>{m.locationName(sc.locationId)}</b>
              </span>
              <span>
                LINES <b>{sc.lines.length}</b>
              </span>
              <span>
                CHOICES <b>{sc.choices.length}</b>
              </span>
            </div>
            <SectionLabel variant="page" text="What happens" />
            <p className={pg.happens} data-role="page-happens">
              {sc.happens}
            </p>
            <Arrival screen={sc} />
            <StagingLine id={id} page />
            <SectionLabel variant="page" text="Picture variants" count={`${rs?.variants.length ?? 0} of 3`} />
            <VariantSlots id={id} />
            <MoreVariants id={id} />
            <SectionLabel variant="page" text="Drawn against" count={1 + Math.min(2, sc.roleIds.length)} />
            <DrawnAgainst id={id} />
          </div>
          <div className={pg.right}>
            <div className={pg.kicker}>
              <span className={pg.chip} data-tone="cyan">
                {id}
              </span>
              <span className={pg.chip}>
                act {roman(act)} · {actRec?.screens ?? 0} screens
              </span>
              {ins.length > 1 && <span className={pg.chip}>{ins.length} ways in</span>}
              {(rs?.findings ?? 0) > 0 && (
                <span className={pg.chip} data-tone="rose">
                  {rs?.findings} found
                </span>
              )}
            </div>
            <h2 className={pg.title} data-role="page-title">
              {sc.title}
            </h2>
            <div className={pg.cast}>
              {[...cast, ...(narrates ? [NARRATOR] : [])].map((r) => (
                <span key={r} className={pg.who}>
                  <Face role={r} size="cast" />
                  <span>
                    <b>{m.roleName(r)}</b>
                    <span className={pg.voice} data-cast={voiceOf(r) ? "" : undefined}>
                      {voiceOf(r) ? "voice cast" : "voice not cast"}
                    </span>
                  </span>
                </span>
              ))}
            </div>
            <SectionLabel variant="page" text="Lines" count={`${sc.lines.length} · ${takes} takes`} />
            {sc.lines.map((l) => (
              <ScriptLine key={l.id} screenId={id} line={l} ear={ear} />
            ))}
            <SectionLabel variant="page" {...waysHead(sc)} />
            {sc.ending !== undefined ? <EndingBanner ending={sc.ending} /> : <WayRows screen={sc} size="page" onGo={go} />}
            <SectionLabel variant="page" text="Reached from" count={ins.length} />
            <FromList id={id} size="page" onGo={go} />
            <div className={pg.acts}>
              {sc.ending === undefined && <Direct words={`three branches from ${id}`} focus={id} />}
              <Direct words={`redraw ${id}`} focus={id} />
              <Locked />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
