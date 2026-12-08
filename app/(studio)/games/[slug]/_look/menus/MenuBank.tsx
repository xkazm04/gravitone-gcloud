"use client";

// THE GAME'S MENUS AS CHANNELS (spark game-engine WP-B3): a strip each - its number and name, its idea, a scope drawn live with
// the player's own tree, and the arm, which is the owner's pick. A round is a row of three, so what was asked for together is
// read together; the engine's plain menus are channel 0, armed while nothing else is.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";

import type { HudStyle } from "@gt/domain/gameLook";

import { MenuFrame } from "./lazy.tsx";
import { PLAIN_MENU, roundsOf, type Menu, type MenuSource } from "./source.ts";
import type { Menus } from "./useMenus.ts";
import m from "./menus.module.css";

export type MenuBankProps = {
  readonly menus: Menus;
  readonly source: MenuSource;
  readonly hud: HudStyle | undefined;
  readonly disabled: boolean;
  readonly onPick: (id: string | null) => void;
};

function MenuStrip({ x, menus, source, hud, disabled, onPick }: MenuBankProps & { readonly x: Menu }) {
  const armed = menus.picked === x.id;
  const shown = menus.onAir.id === x.id;
  return (
    <li className={m.strip} data-armed={armed ? "" : undefined} data-plain={x.id === null ? "" : undefined} aria-label={`Channel ${x.n}, ${x.name}`}>
      <button type="button" className={m.scope} onClick={() => menus.show(x.id)} aria-pressed={shown} aria-label={`${x.name} on the monitor`}>
        <MenuFrame source={source} page="title" device="desktop" hud={hud} sheet={menus.sheetOf(x)} width={320} />
      </button>
      <span className={m.head}>
        <b className={m.n}>{x.n}</b>
        <b className={m.name}>{x.name}</b>
        {/* Pressed again, the armed one gives way to the plain menus; the plain ones give way only to another. */}
        <Button label={armed ? "armed" : "arm"} size="sm" tone="cyan" solid={armed} disabled={disabled} onPress={() => (armed && x.id === null ? undefined : onPick(armed ? null : x.id))} />
      </span>
      <span className={m.idea}>{x.idea}</span>
    </li>
  );
}

export function MenuBank(p: MenuBankProps) {
  const rounds = roundsOf(p.menus.all);
  return (
    <div className={m.bank}>
      {rounds.length === 0 && <Empty label="no menus proposed" />}
      {[...rounds].reverse().map((r) => (
        <section key={r.round} className={m.round} aria-label={`round ${r.round}`}>
          {r.round > 0 && <i className={m.roundN}>round {r.round}</i>}
          <ol className={m.strips}>
            {r.menus.map((x) => (
              <MenuStrip key={x.id} x={x} {...p} />
            ))}
          </ol>
        </section>
      ))}
      <ol className={m.strips}>
        <MenuStrip x={PLAIN_MENU} {...p} />
      </ol>
    </div>
  );
}
