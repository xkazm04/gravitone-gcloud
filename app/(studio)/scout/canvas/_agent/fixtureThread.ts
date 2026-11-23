// THE SCRIPTED THREAD (spark canvas-agent) - a conversation over the FIXTURE scene's real keys, shown when the URL
// says `?chat=fixture`: the specimen cx captures and the legibility lane reads. It holds every piece kind (prose,
// places, a media strip, a tally with rows, proposals of a note, verdicts, a pause and a spend), a proposal already
// dismissed, a place that names nothing on this map (drawn absent), and a last message still waiting on its answer.
// Nothing here is filed: an accept runs the screen's act on the fixture side and its answer stays in the page.
//
// The tally's rows are counted from the scene the page holds (the server fills them on the live side, from the same
// scene; the agent never writes a figure).

import type { Scene } from "../_canvas/scene/types.ts";
import type { AgentTurn, CanvasTurn, Here, TallyRow, UserTurn } from "./kinds.ts";

const AT = "2026-11-21T20:";
const continent: Here = { level: 0, cam: { x: 1800, y: 1400, z: 0.21 }, sel: null, sheet: false, lens: null };
const onComedy: Here = { level: 1, cam: { x: 1400, y: 900, z: 0.62 }, sel: { type: "river", id: "video:kids/comedy" }, sheet: true, lens: "waits" };

const user = (id: string, min: string, here: Here, text?: string, answer?: UserTurn["answer"]): UserTurn => ({
  id, from: "user", at: `${AT}${min}:00.000Z`, here, ...(text === undefined ? {} : { text }), ...(answer === undefined ? {} : { answer }),
});
const agent = (id: string, min: string, replyTo: string, pieces: AgentTurn["pieces"], view?: AgentTurn["view"]): AgentTurn => ({
  id, from: "agent", at: `${AT}${min}:30.000Z`, replyTo, pieces, ...(view === undefined ? {} : { view }),
});

/** State by basin, from the scene's own recount. */
function byBasin(scene: Scene): TallyRow[] {
  return scene.basins.map((b) => ({ label: b.name, cells: [{ key: "kept", n: b.kept }, { key: "undecided", n: b.open }, { key: "rendering", n: b.pending }, { key: "failed", n: b.failed }] }));
}

export function fixtureThread(scene: Scene): CanvasTurn[] {
  return [
    user("fx-u1", "01", continent, "what waits on me tonight"),
    agent("fx-a1", "01", "fx-u1", [
      { kind: "text", text: "Seeds hold most of it, and the kept reel cuts are still silent. Kids / comedy is the river kept most often." },
      { kind: "tally", metric: "state-by-basin", rows: byBasin(scene) },
      { kind: "places", places: [{ type: "river", id: "video:kids/comedy" }, { type: "town", id: "video:kids/comedy@2" }, { type: "port", id: "chan:D1" }] },
    ], [{ op: "lens", lens: "waits" }]),
    user("fx-u2", "03", onComedy, "show me the kids comedy seeds"),
    agent("fx-a2", "03", "fx-u2", [
      { kind: "text", text: "Two seeds from the 10-23 night. The first has a hook; the second repeats last week's premise." },
      { kind: "media", nodes: ["seed:2026-10-23/sd-005", "seed:2026-10-23/sd-001"] },
      { kind: "places", places: [{ type: "item", id: "seed:2026-10-23/sd-005" }, { type: "item", id: "seed:2026-10-23/sd-001" }] },
      { kind: "proposal", proposal: { id: "fx-p-keep", verb: "verdicts", input: { changes: [{ node: "seed:2026-10-23/sd-005", verdict: "keep", reasons: [] }] }, why: "the one with a hook" } },
      { kind: "proposal", proposal: { id: "fx-p-note", verb: "note", input: { kind: "genre", key: "video:kids/comedy", name: "kids / comedy", text: "animals as the straight man", stance: "turn" }, why: "the river repeats its premise" } },
      { kind: "proposal", proposal: { id: "fx-p-pause", verb: "pause", input: { ref: "adult/horror", paused: true }, why: "nothing kept there in three nights" } },
    ], [{ op: "locate", place: { type: "river", id: "video:kids/comedy" }, sheet: true }]),
    user("fx-u3", "05", onComedy, undefined, { proposal: "fx-p-pause", outcome: "dismissed" }),
    user("fx-u4", "06", onComedy, "and the silent reels"),
    agent("fx-a3", "06", "fx-u4", [
      { kind: "text", text: "The cuts sit on the early-nights reel river. Kids / opera has no river on this map." },
      { kind: "places", places: [{ type: "river", id: "reel:early" }, { type: "river", id: "video:kids/opera" }, { type: "basin", id: "reel" }] },
      { kind: "proposal", proposal: { id: "fx-p-run", verb: "audio", input: { verb: "run", nodes: ["out:2026-10-23/c-90"], toCalendar: true, cadence: 2 }, why: "The Rice Race, first to D1" } },
    ]),
    user("fx-u5", "08", onComedy, "slot the rice race on D1 for friday"),
  ];
}
