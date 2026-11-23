// /scout/canvas - the scout's decision graph as a map (docs/scout-canvas-port.md; contest scout-canvas-v2-r2 A/1,
// "Watershed · Weirs"), the alternative to /scout's stage columns until the owner promotes it. The studio as one
// continent: the three content families are basins, every genre and channel a river from the seed highlands to the
// publishing coast, and every point that waits on the operator a weir that opens what clears it.
//
// A Server Component: the view is built here, where the stores are (./_port, the fixture or the real side), and handed
// to one client island (./_canvas/ui/Canvas.tsx) with the Server Actions that write. A read that fails renders the
// store's own sentence.
//
// The production basin (spark character-cores S1) is read here too: the productions and the cores a production can
// cast. A link can arrive on a production's street (`?street=<id>`, `&tray=1` for the cores, `&swap=<core>`
// for a swap's preview, asked here so the street opens on it).
//
// The games basin (spark games S2 WP7) too: every game the side holds, a lane each. A games read that fails is a
// missed feed like the others (the server log names it) and draws no basin.
//
// The conversation with an outside agent (spark canvas-agent) reads its thread from the ledger in the browser;
// `?chat=fixture` shows the scripted thread over the fixture's keys instead (the specimen cx and the legibility lane
// capture).
import type { Metadata } from "next";
import { connection } from "next/server";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { scoutHeaderFacts } from "../../_shell/headerFacts.ts";
import s from "../_scout/scout.module.css";
import { ScoutHead } from "../_scout/ScoutHead.tsx";
import { serverCanvas } from "./_port/port.ts";
import type { CanvasGame, CanvasReel, CanvasSong } from "./_port/contract.ts";
import { serverReels } from "../../reels/_port/port.ts";
import { CANVAS_PORT } from "./_port/wire.ts";
import { canvasNewThreadAct, canvasSayAct, canvasThreadAct } from "./_live/acts.ts";
import { Canvas, type CanvasProds } from "./_canvas/ui/Canvas.tsx";

export const metadata: Metadata = { title: "Gravitone · Scout canvas" };

type Search = Readonly<Record<string, string | string[] | undefined>>;
const one = (raw: Search, k: string): string | undefined => {
  const v = raw[k];
  return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
};

/** A feed the map draws without: the server log names it, so an empty basin can be told from an unread one. The map
 *  itself still shows nothing for it (a mark on the canvas is the open step, architect 2026-11-22). */
const missed = (feed: string, e: unknown): void => {
  console.warn(`[scout] canvas: ${feed} did not read: ${e instanceof Error ? e.message : String(e)}`);
};

/** The basin's read, and the street a link arrives on. A refused read draws no basin; a refused preview opens the
 *  street with the side's sentence. */
async function prodsOf(raw: Search): Promise<CanvasProds> {
  const side = serverCanvas();
  const [ps, cs] = await Promise.all([side.productions(), side.cores()]);
  if (!ps.ok) missed("productions", ps.error);
  if (!cs.ok) missed("cores", cs.error);
  const productions = ps.ok ? ps.value.productions : [];
  const cores = cs.ok ? cs.value.cores : [];
  const street = one(raw, "street");
  if (street === undefined || !productions.some((p) => p.id === street)) return { productions, cores };
  // An old link's `v=a|b|c` (the retired street variants) is read as nothing: it opens the timeline street.
  const swap = one(raw, "swap");
  const pv = swap === undefined ? null : await side.swapPreview({ production: street, core: swap });
  return {
    productions,
    cores,
    open: { production: street, tray: one(raw, "tray") === "1", preview: pv !== null && pv.ok ? pv.value : null, error: pv !== null && !pv.ok ? pv.error.message : null },
  };
}

/** The device's data reels, read through /reels' own port (the same SIDE switch). A failed read files none. */
async function reelsOf(): Promise<readonly CanvasReel[]> {
  try {
    const rows = await serverReels().listReels();
    return rows.map(({ slug, title, hook, stage, poster, strip, seconds, updatedAt, last }) => ({ slug, title, hook, stage, strip, updatedAt, ...(poster === undefined ? {} : { poster }), ...(seconds === undefined ? {} : { seconds }), ...(last === undefined ? {} : { last }) }));
  } catch (e) {
    missed("reels", e);
    return [];
  }
}

/** The kept Suno songs waiting at Mastering, read through the canvas port (the same SIDE switch). A failed read files
 *  none. */
async function songsOf(): Promise<readonly CanvasSong[]> {
  try {
    const got = await serverCanvas().songs();
    if (!got.ok) missed("songs", got.error);
    return got.ok ? got.value : [];
  } catch (e) {
    missed("songs", e);
    return [];
  }
}

/** The side's games, read through the canvas port (the /games port behind it). A failed read files none. */
async function gamesOf(): Promise<readonly CanvasGame[]> {
  try {
    const got = await serverCanvas().games();
    if (!got.ok) missed("games", got.error);
    return got.ok ? got.value.games : [];
  } catch (e) {
    missed("games", e);
    return [];
  }
}

/** The songs' lanes as a key: a genre save that moves a row re-mounts the canvas on the refreshed view (the client
 *  store is built once per mount, ./_canvas/ui/Canvas.tsx). An attach moves no row and keeps the mount. */
function songLanesKey(songs: readonly CanvasSong[]): string {
  let h = 5381;
  for (const sg of songs) for (const ch of `${sg.clipId}=${sg.genre ?? ""};`) h = ((h << 5) + h + ch.charCodeAt(0)) | 0;
  return `songs:${songs.length}:${(h >>> 0).toString(36)}`;
}

export default async function ScoutCanvasPage({ searchParams }: { readonly searchParams: Promise<Search> }) {
  await connection();
  const raw = await searchParams;
  const [view, facts, prod, reels, songs, games] = await Promise.all([serverCanvas().view(), scoutHeaderFacts(), prodsOf(raw), reelsOf(), songsOf(), gamesOf()]);
  const head = <ScoutHead facts={facts} />;
  if (!view.ok) {
    return (
      <div className={s.page}>
        {head}
        <ErrorLine message={`scout canvas: ${view.error.message}`} live />
      </div>
    );
  }
  return (
    <div className={s.page}>
      {head}
      <Canvas key={songLanesKey(songs)} view={{ ...view.value, reels, songs, games }} port={CANVAS_PORT} prod={prod} chat={one(raw, "chat") === "fixture" ? "fixture" : "live"} chatActs={{ say: canvasSayAct, thread: canvasThreadAct, fresh: canvasNewThreadAct }} />
    </div>
  );
}
