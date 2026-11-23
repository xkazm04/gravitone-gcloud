"use client";

// PLAYER VARIANT B - SPECIMEN (spark games S3, /prototype). The game as an illustrated book come alive: each screen is a
// page set in the HUD in force. The HUD's panel colour is the page's paper and its subtitle colour the ink, so the
// HUD's own pairing carries the contrast; its panel shape trims the page (bar = full bleed, box = a trimmed leaf,
// bubble = a rounded leaf, none = no paper, the words straight on the letterbox) and its panel position sets the text
// under, over or beside the plate. Choices are set in the outer margin in the HUD's choice shape. A screen change is a
// page turned: a short entrance, once, never a loop.
//
// The owner's tools sit outside the trim, as a printer's slug under the page; the path and the flags come in on an
// errata slip (the shared OwnerDrawer) only when asked. Esc and the room's keys are the host's (../../PlayerHost.tsx).
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { OwnerDrawer } from "../../OwnerDrawer.tsx";
import type { PlayerProps } from "../../types.ts";
import { Leaf } from "./Leaf.tsx";
import { PressSlug } from "./PressSlug.tsx";
import b from "./playerB.module.css";

const ERRATA = "player-b-errata";

export function PlayerB(props: PlayerProps) {
  const { player, acts } = props;
  return (
    <div className={b.book} data-errata={player.drawerOpen ? "" : undefined}>
      <div className={b.desk}>
        <Leaf {...props} />
        <PressSlug player={player} acts={acts} errataId={ERRATA} />
        {player.voice.failed !== null && <ErrorLine message={player.voice.failed} live />}
      </div>
      {player.drawerOpen && (
        <div id={ERRATA} className={b.errata}>
          <OwnerDrawer {...props} />
        </div>
      )}
    </div>
  );
}
