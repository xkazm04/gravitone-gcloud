"use server";

// THE OWNER STAGES AND CHECKS (spark game-engine WP-E): one staging field set or handed back, a walk kept or dropped, the kept
// takes a track can be made from, and the state search. Server Actions through the one action core, each write one
// lib/games/staging.ts call. None spends. The writes are the owner's alone: an act-scope token is refused, since what
// one sets here is what no agent may move afterwards (lib/games/owned.ts). A read-only game refuses in the store's words.
import { err, ok, type Result } from "@gt/domain/errors";
import type { Searched } from "@gt/domain/gameReadings";
import { validateGame } from "@gt/domain/gameValidate";

import { searchGame, settled } from "../../../../../lib/games/check.ts";
import { readGameNow } from "../../../../../lib/games/jobs.ts";
import { readSettled } from "../../../../../lib/games/settled.ts";
import { dropWalk, handBack, keepWalk, stage } from "../../../../../lib/games/staging.ts";
import type { Saved } from "../../../../../lib/games/store.ts";
import type { Principal } from "../../../../../lib/principal.ts";
import { soundFailure } from "../../../../../lib/sound/store.ts";
import { listTakes } from "../../../../../lib/sound/takes.ts";
import type { SoundKind } from "../../../../../lib/sound/types.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { serverGames, SIDE } from "../../_port/port.ts";
import { actorFor, dropWalkInput, gameInput, handBackInput, keepWalkInput, stageInput, type ActDone, type DropWalkInput, type GameInput, type HandBackInput, type KeepWalkInput, type StageInput, type TrackDone } from "./inputs.ts";

/** A take the owner kept on the audio desk, as a track would be made from it. */
export type KeptTake = { readonly id: string; readonly name: string; readonly kind: SoundKind; readonly seconds?: number; readonly url?: string };

/** The search's answer for the room: the game it was asked of, by its stamp, the screens whose `may-strand` it settled, and
 *  the readings the owner settled as written (lib/games/settled.ts). */
export type GameChecked = Searched & { readonly updatedAt: string; readonly cleared: readonly string[]; readonly settled: readonly string[] };

/** These acts refuse an agent first (`owners`), so every write here is the owner's. */
const OWNER = (act: string) => ({ by: { kind: "owner", act } }) as const;

const owners = async (who: Principal, act: () => Promise<Result<Saved>>): Promise<Result<ActDone>> => {
  if (actorFor(who).kind === "agent") return err("refused", "staging set here is the owner's; an agent stages through gt_games");
  if (SIDE === "fixture") return err("refused", "the fixture side has no game to write (GRAVITONE_PRODUCE_SIDE=fixture)");
  const r = await act();
  return r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length }) : r;
};

const set = action("games stage", stageInput, (i, who) => owners(who, () => stage(i.slug, i.spot, i.value, OWNER("stage"))));
const back = action("games hand back staging", handBackInput, (i, who) => owners(who, () => handBack(i.slug, i.spot, OWNER("hand back staging"))));
const drop = action("games drop walk", dropWalkInput, (i, who) => owners(who, () => dropWalk(i.slug, i.id, OWNER("drop walk"))));
const keep = action("games keep walk", keepWalkInput, async (i, who): Promise<Result<TrackDone>> => {
  let id = "";
  const r = await owners(who, async () => {
    const w = await keepWalk(i.slug, { name: i.name, picks: i.picks, screenId: i.screenId }, OWNER("keep walk"));
    if (w.ok) id = w.value.id;
    return w;
  });
  return r.ok ? ok({ ...r.value, id }) : r;
});

const takes = action("games kept takes", gameInput, async (): Promise<Result<readonly KeptTake[]>> => {
  if (SIDE === "fixture") return ok([]);
  try {
    const kept = await listTakes({ verdict: "kept" });
    return ok(
      kept.map((t) => {
        const seconds = t.measured?.durationS ?? t.durationS;
        return { id: t.id, name: t.label ?? t.title, kind: t.kind, ...(seconds === null ? {} : { seconds }), ...(t.file === null ? {} : { url: `/api/sound/takes/${encodeURIComponent(t.id)}/file` }) };
      }),
    );
  } catch (e) {
    return soundFailure(e);
  }
});

const check = action("games check", gameInput, async (i): Promise<Result<GameChecked>> => {
  // The fixture universe's game is searched as it is; the real one as its file reads now, not as the room last read it.
  const g = SIDE === "fixture" ? await serverGames().room(i.slug).then((v): Result<NonNullable<typeof v>["game"]> => (v === undefined ? err("not-found", `${i.slug} is not a game`) : ok(v.game))) : readGameNow(i.slug);
  if (!g.ok) return g;
  const marks = SIDE === "fixture" ? ok([]) : await readSettled(g.value);
  if (!marks.ok) return marks;
  const x = await searchGame(g.value);
  return ok({ ...x, updatedAt: g.value.updatedAt, cleared: settled(g.value, validateGame(g.value), x).cleared, settled: marks.value });
});

export async function stageAction(input: StageInput): Promise<ActionResult<ActDone>> {
  return set(input);
}
export async function handBackAction(input: HandBackInput): Promise<ActionResult<ActDone>> {
  return back(input);
}
export async function keptTakesAction(input: GameInput): Promise<ActionResult<readonly KeptTake[]>> {
  return takes(input);
}
export async function keepWalkAction(input: KeepWalkInput): Promise<ActionResult<TrackDone>> {
  return keep(input);
}
export async function dropWalkAction(input: DropWalkInput): Promise<ActionResult<ActDone>> {
  return drop(input);
}
export async function checkGameAction(input: GameInput): Promise<ActionResult<GameChecked>> {
  return check(input);
}
