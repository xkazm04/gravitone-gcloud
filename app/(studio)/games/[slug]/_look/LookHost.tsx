"use client";

// THE LOOK DEPARTMENT (spark games S3 P0): the room's sixth lens, key L - a game's HUD and art style as proposals in
// threes, the owner's pick, a preview of a HUD over the screen in hand, and the asks for three new. Drawn over the
// floor, so the stage beneath keeps its place and the arrows still walk the screen in hand the previews follow. The
// state is ./useLook.ts; the three directions (./variants/A|B|C) draw it from one props type (./types.ts) behind a
// throwaway A/B/C strip (/prototype Phase 2).
import { useMemo, useState } from "react";

import { HUD_FONT_FACTS, HUD_FONTS } from "@gt/domain/gameLook";

import { pictureUrl } from "../../_port/types.ts";
import { hudFamily } from "../../_fonts/family.ts";
import { playView } from "../_player/playView.ts";
import type { PlayerRole } from "../_player/types.ts";
import { VariantTabs, type Variant } from "../_player/VariantTabs.tsx";
import { useRoom } from "../_room/RoomContext.tsx";
import type { LookFont, LookProps } from "./types.ts";
import { useLook, type LookPicks } from "./useLook.ts";
import { LookA } from "./variants/A/LookA.tsx";
import { LookB } from "./variants/B/LookB.tsx";
import { LookC } from "./variants/C/LookC.tsx";
import l from "./look.module.css";

const DRAWN = { A: LookA, B: LookB, C: LookC } as const;
const FONTS: readonly LookFont[] = HUD_FONTS.map((id) => ({ id, ...HUD_FONT_FACTS[id], family: hudFamily(id) }));

export function LookHost({ picks, onPick }: { readonly picks: LookPicks; readonly onPick: (p: LookPicks) => void }) {
  const { m, s, select, acts, refresh, locked, elsewhere } = useRoom();
  const view = m.view;
  const [variant, setVariant] = useState<Variant>("A");
  const pv = useMemo(() => playView(view), [view]);
  const screens = useMemo(() => new Map(pv.screens.map((x) => [x.id, x])), [pv]);
  const roles = useMemo(
    () => new Map(view.game.roles.map((r): [string, PlayerRole] => {
      const face = pictureUrl(view.sheets[r.id], 320);
      return [r.id, { id: r.id, name: r.name, cast: r.voiceId !== undefined, ...(face === undefined ? {} : { face }) }];
    })),
    [view],
  );
  const sel = m.screen.has(s.sel) ? s.sel : m.start;
  const look = useLook({ view, sel, picks, onPick, say: acts.say, select: (id) => select(id, "centre"), refresh });
  const concept = view.game.concepts.find((c) => c.picked === true) ?? view.game.concepts[0];
  const props: LookProps = {
    game: { slug: view.game.slug, title: view.game.title, side: view.side, elsewhere, ...(concept === undefined ? {} : { look: concept.look }), ...(locked === undefined ? {} : { locked }) },
    screens,
    roles,
    fonts: FONTS,
    sel,
    look: look.state,
    acts: look.acts,
  };
  const Drawn = DRAWN[variant];
  return (
    <section className={l.host} data-role="look" aria-label="Look">
      <div className={l.tabs}>
        <VariantTabs value={variant} onChange={setVariant} label="Look variant" />
      </div>
      <Drawn {...props} />
    </section>
  );
}
