"use client";

// LOOK VARIANT A - CINEMA (spark games S3, /prototype). The Look department as a grading bay. HUD: every proposal hung
// as a strip of film down the same six screens of the game (./reel.ts - the opening, the screen in hand, the heaviest
// dialogue, the most choices, the longest line, an ending), side by side in the dailies (./Dailies.tsx), so a HUD is
// judged across the story; the frame in hand graded at working size on the bench (./Bench.tsx); and one frame near
// play size in the projection (./Projection.tsx), the third level. Art style: the proposals as graded reference stills
// side by side (./Stills.tsx). The pick is a print mark. Every frame is the player's own (../../../_player/variants/A/
// Letterbox.tsx), so what is graded here is what is played.
//
// Different from the stub: the stub tried each HUD over the one screen in hand, one card apiece; here a HUD is seen
// over the whole reel at once, compared row against row, and opened at size without leaving the bay.
import { useMemo, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";

import type { LookAsk, LookProps } from "../../types.ts";
import { Bench } from "./Bench.tsx";
import { Dailies, type BenchAt } from "./Dailies.tsx";
import { Projection } from "./Projection.tsx";
import { gradingReel } from "./reel.ts";
import { Stills } from "./Stills.tsx";
import b from "./bay.module.css";

const ASK_LABEL: Readonly<Record<LookAsk, string>> = {
  hud: "three new HUDs",
  art: "three new art styles",
};

function Ask({ what, props }: { readonly what: LookAsk; readonly props: LookProps }) {
  const { look, acts, game } = props;
  return (
    <Button
      label={ASK_LABEL[what]}
      size="sm"
      glyph="agent"
      disabled={game.locked !== undefined || (look.asking !== null && look.asking !== what)}
      pending={look.asking === what}
      {...(look.asked.has(what) ? { badge: { label: "asked", tone: "emerald" as const } } : {})}
      onPress={() => acts.ask(what)}
    />
  );
}

export function LookA(props: LookProps) {
  const { game, screens, roles, fonts, sel, look, acts } = props;
  const [tab, setTab] = useState<LookAsk>("hud");
  const [at, setAt] = useState<BenchAt | null>(null);
  const reel = useMemo(() => gradingReel(screens, sel, roles), [screens, sel, roles]);
  const start = useMemo(() => [...screens.values()].find((s) => s.beat === 0)?.id, [screens]);

  const benchHud = look.hud.find((h) => h.id === at?.hudId) ?? look.hud.find((h) => h.id === look.pickedHud) ?? look.hud[0];
  const benchFrame = reel.find((f) => f.slate === at?.slate) ?? reel.find((f) => f.slate === "in hand") ?? reel[0];
  const shownHud = look.preview === null ? undefined : look.hud.find((h) => h.id === look.preview?.hudId);
  const shownScreen = look.preview === null ? undefined : screens.get(look.preview.screenId);
  const printHud = (id: string): void => acts.pickHud(look.pickedHud === id ? null : id);

  return (
    <div className={b.bay}>
      <header className={b.head}>
        <Seg
          label="Look"
          options={[
            { value: "hud", label: "HUD and type", count: look.hud.length },
            { value: "art", label: "art style", count: look.art.length },
          ]}
          value={tab}
          onChange={setTab}
        />
        {look.source === "fixture" && <Chip label="fixture" tone="violet" casing="lower" />}
        {game.locked !== undefined && <Chip label={`on ${game.locked}`} tone="violet" casing="lower" />}
        <span className={b.ask}>
          <Ask what={tab} props={props} />
        </span>
      </header>
      {look.error !== null && <ErrorLine message={look.error} live />}
      {tab === "hud" ? (
        benchHud === undefined || benchFrame === undefined ? (
          <Empty label="no HUD proposed" />
        ) : (
          <div className={b.body}>
            <Dailies huds={look.hud} reel={reel} picked={look.pickedHud} bench={{ hudId: benchHud.id, slate: benchFrame.slate }} onBench={setAt} elsewhere={game.elsewhere} sel={sel} start={start} />
            <Bench
              hud={benchHud}
              frame={benchFrame}
              printed={look.pickedHud === benchHud.id}
              onPrint={() => printHud(benchHud.id)}
              onProject={() => acts.preview(benchHud.id, benchFrame.screen.id)}
              fonts={fonts}
              elsewhere={game.elsewhere}
              sel={sel}
              start={start}
            />
          </div>
        )
      ) : look.art.length === 0 ? (
        <Empty label="no art style proposed" />
      ) : (
        <Stills art={look.art} picked={look.pickedArt} onPick={acts.pickArt} elsewhere={game.elsewhere} />
      )}
      {shownHud !== undefined && shownScreen !== undefined && (
        <Projection
          huds={look.hud}
          reel={reel}
          hud={shownHud}
          screen={shownScreen}
          roles={roles}
          printed={look.pickedHud === shownHud.id}
          onPrint={() => printHud(shownHud.id)}
          onShow={acts.preview}
          onClose={acts.closePreview}
          elsewhere={game.elsewhere}
          sel={sel}
          start={start}
        />
      )}
    </div>
  );
}
