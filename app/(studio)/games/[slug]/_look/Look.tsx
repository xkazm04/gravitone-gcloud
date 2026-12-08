"use client";

// THE LOOK DEPARTMENT - A MIXING DESK (spark games S3; the owner's pick of the round's three directions). The art
// styles are the input sources (patching one is the pick); the HUD proposals are channel strips; the channel on the
// monitor plays live and large over a real screen of the game on the room's target - the player's own hardware - and
// its every parameter is a control in the editor, which stands in the inspector's column with the target's spec plate
// above it. Arming a channel is the pick, written to the game. The owner may tweak a channel (the agent proposes, the
// owner refines); a tweak goes through useLook's one door, is marked `session`, and kept becomes a tuned channel of
// its own beside the proposal. A read-only game takes no pick, keep or drop. Whose the proposals are is a fact on the desk: the
// fixture's stand-ins are tagged `fixture`, never the agent's. The desk lays itself out by the room it is given
// (./look.module.css `desk`): a bank beside the monitor when short, a full desk when wide and tall.
//
// The channels are two banks (spark game-engine WP-B3): the HUDs, and the menus around the story (./menus). The bank that is up
// has the strips, the monitor and the rack; the art styles feed both.
import { useState } from "react";

import { DeviceSwitch } from "@gt/ui/components/device/DeviceSwitch.tsx";
import { Readout } from "@gt/ui/components/device/Readout.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";

import { readoutOf } from "../_player/devices/target.ts";
import { AskThree } from "./AskThree.tsx";
import { ChannelEditor } from "./ChannelEditor.tsx";
import { ChannelStrip } from "./ChannelStrip.tsx";
import { CompareSheet } from "./CompareSheet.tsx";
import { hudInForce } from "./hud.ts";
import { InputBay } from "./InputBay.tsx";
import { BankHead } from "./menus/BankHead.tsx";
import { LazyMenuMonitor } from "./menus/lazy.tsx";
import { MenuBank } from "./menus/MenuBank.tsx";
import { MenuCompare } from "./menus/MenuCompare.tsx";
import { MenuPages } from "./menus/MenuPages.tsx";
import { Monitor } from "./Monitor.tsx";
import { moved, styleOf } from "./params.ts";
import type { LookProps } from "./types.ts";
import d from "./look.module.css";

export function Look(props: LookProps) {
  const { game, screens, roles, sel, look, acts, target, drawn, ground, sampled, menus, source } = props;
  const [comparing, setComparing] = useState(false);
  const of = (h: (typeof look.hud)[number]) => styleOf(look.tweaks, h);
  const monitorId = look.preview?.hudId ?? look.pickedHud ?? look.hud[0]?.id;
  const n = Math.max(0, look.hud.findIndex((h) => h.id === monitorId));
  const onAir = look.hud[n];
  const onAirStyle = onAir === undefined ? undefined : of(onAir);
  const s = screens.get(sel);
  const l = s?.lines.find((x) => !x.narrator) ?? s?.lines[0];
  const speaker = l === undefined || l.narrator ? undefined : (roles.get(l.roleId)?.name ?? l.speaker);
  const base = { picture: s?.picture, alt: s?.title ?? sel, absent: s?.drawn === true ? game.elsewhere : "not drawn", ground };
  let k = 0;
  const choiceFeed = { ...base, choices: (s?.choices ?? []).map((c) => ({ id: c.id, label: c.label, key: ++k })) };
  const lineFeed = { ...base, speaker, text: l?.text ?? s?.happens, choices: [] };
  const patched = look.art.find((a) => a.id === look.pickedArt);
  const tweakCount = (h: (typeof look.hud)[number]): number => moved(h, of(h)).size;
  const off = game.locked !== undefined;
  const onMenus = menus.bank === "menus";
  // The HUD the player draws the game in: the menus take its colours and faces.
  const worn = hudInForce(look.hud, look.pickedHud);
  const compare = (): void => setComparing(true);
  return (
    <>
      <div className={d.desk}>
        <section className={d.inputs} aria-label="Inputs">
          <header className={d.row}>
            <CapsHeading text="inputs" tally={{ value: look.art.length }} />
            <AskThree what="art" label="three art styles" look={look} locked={off} onAsk={acts.ask} />
          </header>
          <InputBay art={look.art} picked={look.pickedArt} standIn={look.standIn.art} elsewhere={game.elsewhere} disabled={off} {...(drawn === undefined ? {} : { drawn })} onPatch={(id) => acts.pickArt(look.pickedArt === id ? null : id)} />
        </section>
        {look.error !== null && (
          <div className={d.error}>
            <ErrorLine message={look.error} live />
          </div>
        )}
        <section className={d.channels} aria-label={onMenus ? "Menus" : "HUD styles"}>
          <BankHead menus={menus} look={look} locked={off} onAsk={acts.ask} />
          {onMenus ? (
            <MenuBank menus={menus} source={source} hud={worn} disabled={off} onPick={acts.pickMenu} />
          ) : look.hud.length === 0 ? (
            <Empty label="no HUD styles proposed" />
          ) : (
            <ol className={d.strips}>
              {look.hud.map((h, i) => (
                <ChannelStrip key={h.id} n={i + 1} hud={h} style={of(h)} tweaks={tweakCount(h)} fixture={look.standIn.hud.includes(h.id)} tunedFrom={h.parent === undefined ? undefined : look.hud.findIndex((x) => x.id === h.parent) + 1 || undefined} armed={look.pickedHud === h.id} disabled={off} monitored={h.id === onAir?.id} screen={lineFeed} onArm={() => acts.pickHud(look.pickedHud === h.id ? null : h.id)} onMonitor={() => acts.preview(h.id, sel)} />
              ))}
            </ol>
          )}
        </section>
        <div className={d.monitor}>
          {onMenus ? (
            <LazyMenuMonitor title={game.title} menus={menus} source={source} hud={worn} device={target.device} safe={target.safe} onCompare={menus.all.length > 2 ? compare : undefined} />
          ) : (
            <Monitor game={game} screens={screens} roles={roles} sel={sel} acts={acts} n={n + 1} hud={onAirStyle} tweaked={onAir !== undefined && tweakCount(onAir) > 0} device={target.device} safe={target.safe} fixture={onAir !== undefined && look.standIn.hud.includes(onAir.id)} {...(look.hud.length > 1 ? { onCompare: compare } : {})} undrawnArt={patched !== undefined && patched.sample === undefined ? patched.name : undefined} sampled={sampled} ground={ground} />
          )}
        </div>
      </div>
      <aside className={d.rack} aria-label="Channel">
        <div className={d.target}>
          <DeviceSwitch device={target.device} onDevice={target.setDevice} safe={target.safe} onSafe={target.setSafe} />
          <Readout device={target.device} {...(onMenus ? {} : readoutOf(target.device, onAirStyle))} />
        </div>
        {onMenus && <MenuPages menus={menus} source={source} hud={worn} device={target.device} />}
        {!onMenus && onAir !== undefined && onAirStyle !== undefined && <ChannelEditor n={n + 1} hud={onAir} style={onAirStyle} onTweak={(next) => acts.tweak(onAir.id, next)} onKeep={off ? undefined : () => acts.keep(onAir.id)} onDrop={off ? undefined : () => acts.drop(onAir.id)} />}
      </aside>
      {comparing && onMenus && <MenuCompare menus={menus} source={source} hud={worn} device={target.device} disabled={off} onPick={acts.pickMenu} onClose={() => setComparing(false)} />}
      {comparing && !onMenus && (
        <CompareSheet
          channels={look.hud.map((h) => ({ hud: h, style: of(h), tweaked: tweakCount(h) > 0 }))}
          armed={look.pickedHud}
          disabled={off}
          device={target.device}
          line={lineFeed}
          choices={choiceFeed}
          where={`${sel} · ${s?.title ?? ""}`}
          onArm={(id) => acts.pickHud(id)}
          onClose={() => setComparing(false)}
        />
      )}
    </>
  );
}
