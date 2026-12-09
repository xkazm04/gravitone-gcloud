"use client";

// THE DESK'S SECOND BANK (spark game-engine WP-B3): which of the two banks is up - the HUDs or the menus - which menus stand on
// the monitor and on which page, and their stylesheets. A stylesheet is up to 16 KB and nine are held, so none comes with the
// room: they are read one at a time once the bank is up, the one on the monitor first, and kept for the visit. One that
// cannot be read says why and is asked for again the next time the department opens.
import { useEffect, useMemo, useState } from "react";

import type { ShellPage } from "@gt/domain/gameShell";

import type { RoomShells } from "../../../_port/types.ts";
import type { RoomActs } from "../../_room/acts.ts";
import { menuOnAir, menusOf, type Menu } from "./source.ts";

export type Bank = "hud" | "menus";
/** A stylesheet as read; `css` absent with no failure = the plain one, which has none. */
export type Sheet = { readonly css?: string; readonly failed?: string };

const PLAIN: Sheet = {};
/** Keyed by everything that tells one proposal from another: an id freed by a dropped round may be used again. */
const kept = new Map<string, Sheet>();

export type Menus = {
  readonly bank: Bank;
  readonly setBank: (b: Bank) => void;
  readonly all: readonly Menu[];
  readonly picked: string | null;
  readonly onAir: Menu;
  readonly show: (id: string | null) => void;
  readonly page: ShellPage;
  readonly setPage: (p: ShellPage) => void;
  /** undefined while it is read. */
  readonly sheetOf: (m: Menu) => Sheet | undefined;
};

export function useMenus(slug: string, shells: RoomShells, readShell: RoomActs["readShell"]): Menus {
  const [bank, setBank] = useState<Bank>("hud");
  const [pressed, show] = useState<string | null>();
  const [page, setPage] = useState<ShellPage>("title");
  const [failed, setFailed] = useState<ReadonlyMap<string, Sheet>>(new Map());
  const [, setRead] = useState(0);
  const all = useMemo(() => menusOf(shells), [shells]);
  const onAir = menuOnAir(all, pressed, shells.picked);
  const keyOf = (m: Menu): string => `${slug} ${m.id ?? ""} ${m.round ?? 0} ${m.name}`;
  const sheetOf = (m: Menu): Sheet | undefined => (m.id === null ? PLAIN : (kept.get(keyOf(m)) ?? failed.get(keyOf(m))));

  const next = bank === "menus" ? [onAir, ...all].find((m) => sheetOf(m) === undefined) : undefined;
  const id = next?.id;
  const key = next === undefined ? undefined : keyOf(next);
  useEffect(() => {
    if (id === undefined || id === null || key === undefined) return;
    let live = true;
    const fail = (why: string): void => (live ? setFailed((m) => new Map(m).set(key, { failed: why })) : undefined);
    readShell({ slug, id }).then(
      (r) => {
        if (!r.ok) return fail(r.error.error);
        kept.set(key, { css: r.value.css });
        if (live) setRead((n) => n + 1);
      },
      (e: unknown) => fail(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [slug, id, key, readShell]);

  return { bank, setBank, all, picked: shells.picked ?? null, onAir, show, page, setPage, sheetOf };
}
