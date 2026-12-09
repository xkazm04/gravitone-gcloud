"use client";

// THE CHANNELS' HEAD (spark game-engine WP-B3), in the room's Look department and in the new game's Look step: the two banks the
// strips hold, as a console pages its faders - the HUDs and the menus, each with its count, one up at a time - and the ask
// for three more of the one that is up.
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";

import { AskThree } from "../AskThree.tsx";
import type { LookActs, LookState } from "../types.ts";
import type { Menus } from "./useMenus.ts";
import d from "../look.module.css";

export function BankHead({ menus, look, locked, onAsk }: { readonly menus: Menus; readonly look: LookState; readonly locked: boolean; readonly onAsk: LookActs["ask"] }) {
  return (
    <header className={d.row}>
      <CapsHeading text="channels" />
      <Seg
        label="Bank"
        value={menus.bank}
        onChange={menus.setBank}
        options={[
          { value: "hud", label: "HUD", count: look.hud.length },
          { value: "menus", label: "menus", count: menus.all.length - 1 },
        ]}
      />
      {menus.bank === "hud" ? <AskThree what="hud" label="three HUD styles" look={look} locked={locked} onAsk={onAsk} /> : <AskThree what="menus" label="three menus" look={look} locked={locked} onAsk={onAsk} />}
    </header>
  );
}
