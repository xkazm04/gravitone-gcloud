"use client";

// THE STUB EVERY LOOK VARIANT STARTS FROM (spark games S3 P0, throwaway: /prototype Phase 5 deletes it with the tab
// strip). A minimal working department over the one props type: each proposed HUD over the screen in hand, with its
// faces and its pick; the art styles with their sample or its absence; the asks for three new; one HUD previewed large.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { pictureUrl } from "../../_port/types.ts";
import { HudFrame } from "./HudFrame.tsx";
import type { LookAsk, LookProps } from "./types.ts";
import st from "./stub.module.css";

function Ask({ what, label, props }: { readonly what: LookAsk; readonly label: string; readonly props: LookProps }) {
  const { look, acts, game } = props;
  return (
    <Button
      label={label}
      size="sm"
      glyph="agent"
      disabled={game.locked !== undefined || (look.asking !== null && look.asking !== what)}
      pending={look.asking === what}
      {...(look.asked.has(what) ? { badge: { label: "sent", tone: "emerald" as const } } : {})}
      onPress={() => acts.ask(what)}
    />
  );
}

export function StubLook(props: LookProps) {
  const { game, screens, roles, fonts, sel, look, acts } = props;
  const s = screens.get(sel);
  const line = s?.lines.find((l) => !l.narrator) ?? s?.lines[0];
  const speaker = line === undefined || line.narrator ? undefined : (roles.get(line.roleId)?.name ?? line.speaker);
  const font = (id: string): string => fonts.find((f) => f.id === id)?.name ?? id;
  const shown = look.preview === null ? undefined : look.hud.find((h) => h.id === look.preview?.hudId);
  const ps = look.preview === null ? undefined : screens.get(look.preview.screenId);
  return (
    <div className={st.stub}>
      <header className={st.head}>
        <span className={st.sel}>
          {sel} · {s?.title ?? ""}
        </span>
        {look.source === "fixture" && <Chip label="fixture" tone="violet" casing="lower" />}
        <Ask what="hud" label="three HUD styles" props={props} />
        <Ask what="art" label="three art styles" props={props} />
      </header>
      {look.error !== null && <ErrorLine message={look.error} live />}
      {shown !== undefined && ps !== undefined ? (
        <div className={st.preview}>
          <HudFrame hud={shown} picture={ps.picture} alt={ps.title} absent={ps.drawn ? game.elsewhere : "not drawn"} speaker={speaker} text={line?.text} className={st.big} />
          <Button label="close" size="sm" onPress={acts.closePreview} />
        </div>
      ) : (
        <ol className={st.huds} aria-label="HUD styles">
          {look.hud.map((h) => (
            <li key={h.id} className={st.hud} data-picked={look.pickedHud === h.id ? "" : undefined}>
              <button type="button" className={st.frameBtn} onClick={() => acts.preview(h.id, sel)} aria-label={`Preview ${h.name} over ${sel}`}>
                <HudFrame hud={h} picture={s?.picture} alt="" absent={s?.drawn === true ? game.elsewhere : "not drawn"} speaker={speaker} text={line?.text} width={640} />
              </button>
              <b className={st.name}>{h.name}</b>
              <span className={st.idea}>{h.idea}</span>
              <span className={st.meta}>
                {font(h.fonts.display)} · {font(h.fonts.text)} · {h.panel.shape} {h.panel.position} · {h.choices.shape} {h.choices.layout}
              </span>
              <Button label={look.pickedHud === h.id ? "picked" : "pick"} size="sm" tone={look.pickedHud === h.id ? "cyan" : "neutral"} onPress={() => acts.pickHud(h.id)} />
            </li>
          ))}
        </ol>
      )}
      <ol className={st.arts} aria-label="Art styles">
        {look.art.map((a) => (
          <li key={a.id} className={st.art} data-picked={look.pickedArt === a.id ? "" : undefined}>
            {a.sample?.url !== undefined ? <Plate src={pictureUrl(a.sample)} alt={a.name} width={320} className={st.sample} /> : <PlateMissing label={a.sampleSha === undefined ? "no sample drawn" : game.elsewhere} className={st.sample} />}
            <b className={st.name}>{a.name}</b>
            <span className={st.idea}>{a.look}</span>
            {a.sampleScreenId !== undefined && <span className={st.meta}>sample · {a.sampleScreenId}</span>}
            <Button label={look.pickedArt === a.id ? "picked" : "pick"} size="sm" tone={look.pickedArt === a.id ? "cyan" : "neutral"} onPress={() => acts.pickArt(a.id)} />
          </li>
        ))}
      </ol>
    </div>
  );
}
