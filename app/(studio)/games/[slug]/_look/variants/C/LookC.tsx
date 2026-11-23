"use client";

// LOOK VARIANT C - CONSOLE (spark games S3, /prototype): the Look department as a mixing desk. The art styles are the
// input sources along the top (patching one is the pick); the HUD proposals are channel strips, every parameter a
// control showing its value; the channel on the monitor plays live and large over a real screen of the game on a
// chosen target - the player's own hardware. Arming a channel is the pick. The owner may tweak a channel to hear the
// change (the agent proposes, the owner refines); a tweak lives on this desk for this visit and is marked `session`.
// Whose the proposals are is a fact on the desk: the fixture's stand-ins are tagged `fixture`, never the agent's.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";

import type { DeviceId } from "../../../_player/variants/C/devices/devices.ts";
import type { LookAsk, LookProps } from "../../types.ts";
import { ChannelEditor } from "./ChannelEditor.tsx";
import { ChannelStrip } from "./ChannelStrip.tsx";
import { CompareSheet } from "./CompareSheet.tsx";
import { InputBay } from "./InputBay.tsx";
import { Monitor, type Shown } from "./Monitor.tsx";
import { useTweaks } from "./useTweaks.ts";
import d from "./desk.module.css";

function Ask({ what, label, props }: { readonly what: LookAsk; readonly label: string; readonly props: LookProps }) {
  const { look, acts, game } = props;
  return (
    <Button
      label={label}
      size="sm"
      glyph="agent"
      disabled={game.locked !== undefined || (look.asking !== null && look.asking !== what)}
      pending={look.asking === what}
      {...(look.asked.has(what) ? { badge: { label: "asked", tone: "emerald" as const } } : {})}
      onPress={() => acts.ask(what)}
    />
  );
}

export function LookC(props: LookProps) {
  const { game, screens, roles, sel, look, acts } = props;
  const tweaks = useTweaks();
  const [device, setDevice] = useState<DeviceId>("tv");
  const [shown, setShown] = useState<Shown>("line");
  const [comparing, setComparing] = useState(false);
  const monitorId = look.preview?.hudId ?? look.pickedHud ?? look.hud[0]?.id;
  const n = Math.max(0, look.hud.findIndex((h) => h.id === monitorId));
  const onAir = look.hud[n];
  const s = screens.get(sel);
  const l = s?.lines.find((x) => !x.narrator) ?? s?.lines[0];
  const speaker = l === undefined || l.narrator ? undefined : (roles.get(l.roleId)?.name ?? l.speaker);
  const base = { picture: s?.picture, alt: s?.title ?? sel, absent: s?.drawn === true ? game.elsewhere : "not drawn" };
  let k = 0;
  const choiceFeed = { ...base, choices: (s?.choices ?? []).map((c) => ({ id: c.id, label: c.label, key: ++k })) };
  const lineFeed = { ...base, speaker, text: l?.text ?? s?.happens, choices: [] };
  const patched = look.art.find((a) => a.id === look.pickedArt);
  const fixture = look.source === "fixture" ? <SourceTag kind="fixture" /> : null;
  return (
    <div className={d.desk}>
      <section className={d.inputs} aria-label="Inputs">
        <header className={d.inHead}>
          <CapsHeading text="inputs" tally={{ value: look.art.length }} />
          <span className={d.tags}>
            {fixture}
            <Ask what="art" label="three art styles" props={props} />
          </span>
        </header>
        <InputBay art={look.art} picked={look.pickedArt} elsewhere={game.elsewhere} onPatch={(id) => acts.pickArt(look.pickedArt === id ? null : id)} />
      </section>
      {look.error !== null && <ErrorLine message={look.error} live />}
      <div className={d.floor}>
        <section className={d.channels} aria-label="HUD styles">
          <header className={d.row}>
            <CapsHeading text="channels" tally={{ value: look.hud.length }} />
            {fixture}
            <Ask what="hud" label="three HUD styles" props={props} />
            <span className={d.end}>{look.hud.length > 1 && <Button label="compare" size="sm" onPress={() => setComparing(true)} />}</span>
          </header>
          {look.hud.length === 0 ? (
            <Empty label="no HUD styles proposed" />
          ) : (
            <ol className={d.strips}>
              {look.hud.map((h, i) => (
                <ChannelStrip
                  key={h.id}
                  n={i + 1}
                  hud={h}
                  style={tweaks.of(h)}
                  tweaks={tweaks.moved(h).size}
                  armed={look.pickedHud === h.id}
                  monitored={h.id === onAir?.id}
                  screen={lineFeed}
                  onArm={() => acts.pickHud(look.pickedHud === h.id ? null : h.id)}
                  onMonitor={() => acts.preview(h.id, sel)}
                />
              ))}
            </ol>
          )}
        </section>
        <Monitor
          game={game}
          screens={screens}
          roles={roles}
          sel={sel}
          acts={acts}
          n={n + 1}
          hud={onAir === undefined ? undefined : tweaks.of(onAir)}
          tweaked={onAir !== undefined && tweaks.moved(onAir).size > 0}
          device={device}
          onDevice={setDevice}
          shown={shown}
          onShown={setShown}
          undrawnArt={patched !== undefined && patched.sample === undefined ? patched.name : undefined}
        />
        {onAir !== undefined && <ChannelEditor n={n + 1} hud={onAir} style={tweaks.of(onAir)} moved={tweaks.moved(onAir)} onSet={tweaks.set} onReset={() => tweaks.reset(onAir.id)} />}
      </div>
      {comparing && (
        <CompareSheet
          channels={look.hud.map((h) => ({ hud: h, style: tweaks.of(h), tweaked: tweaks.moved(h).size > 0 }))}
          armed={look.pickedHud}
          device={device}
          line={lineFeed}
          choices={choiceFeed}
          where={`${sel} · ${s?.title ?? ""}`}
          onArm={(id) => acts.pickHud(id)}
          onClose={() => setComparing(false)}
        />
      )}
    </div>
  );
}
