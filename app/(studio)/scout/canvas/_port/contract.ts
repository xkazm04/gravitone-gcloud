// THE SCOUT CANVAS'S PORT AS THE SCREEN HOLDS IT - client-safe (types only). The server builds ONE CanvasView (the
// decision graph, the publishing channels with their episodes, the pictures, the operator's notes, the reels' audio
// and their slots) and every write answers in the action core's envelope (app/_server/actionCore.ts) with what the
// screen needs to redraw. docs/scout-canvas-port.md is the plan; the tables the screen draws by are ../_canvas/tables.ts.

import type { ScoutGraph } from "@gt/domain/scoutGraph";
import type { CoreRef, Production, SwapPreview } from "@gt/domain/productionGraph";
import type { Channel, Episode } from "@gt/domain/channel";
import type { TrackFacts, TrackFactsPatch } from "@gt/domain/track";

import type { ReelRow } from "../../../reels/_port/types.ts";
import type { RejectReport } from "../../../../../lib/reel/reject.ts";
import type { SongAwaitingMaster } from "../../../../../lib/suno/types.ts";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { GameFacts } from "../../../games/_list/facts.ts";
import type { AnchorKind, Decision, Stance, Verdict } from "../_canvas/tables.ts";

/** A publishing channel and its episodes, as the channel store holds them. */
export type CanvasChannel = { readonly channel: Channel & { readonly look?: string }; readonly episodes: readonly Episode[] };

/** A decision story as the games basin draws it: one lane, its stage lit on the road (spark games S2 WP7). */
export type CanvasGame = GameFacts;

/** A picture or a film of a node, as a browser URL (the scout file door). */
export type CanvasFile = {
  readonly type: "image" | "video";
  readonly src: string;
  /** Its file name (panel-1.png, strip.mp4). */
  readonly from: string;
  /** A film's audio stream, when known: every reel the GPU renders is silent. */
  readonly audio?: boolean;
};

/** What the screen can show of a node. `cells`: the Board's items for it while its packet is open. */
export type CanvasMedia = {
  readonly files: readonly CanvasFile[];
  readonly cells?: readonly string[];
};

/** A note for the next scouting, pinned where the operator pinned it. */
export type ScoutNote = {
  readonly id: string;
  readonly kind: AnchorKind;
  /** The anchor's key: a basin, `<basin>/<province>`, a channel id, a river key, `<river>@<stage>`, a node id. */
  readonly key: string;
  /** The anchor's name as it read when pinned. */
  readonly name: string;
  readonly text: string;
  readonly stance: Stance;
  /** ISO time. */
  readonly at: string;
};

/** The next round's goal: words and per-channel targets (episodes to make). */
export type RoundGoal = { readonly text: string; readonly targets: readonly { readonly channel: string; readonly n: number }[] };

/** A reel's road to the calendar (tables.ts CHAIN): steps done, its brief, its decision. */
export type ReelAudio = {
  readonly step: number;
  readonly brief?: { readonly vo: readonly string[]; readonly hits: readonly string[]; readonly dur: number };
  readonly decision?: Decision;
  readonly channel?: string;
};

/** A release slot a reel holds (the calendar's slot, keyed back to the node). `day` counts from `CanvasView.today`. */
export type CanvasSlot = {
  readonly id: string;
  readonly node: string;
  readonly channel: string;
  readonly day: number;
  readonly time: string;
  readonly state: "scheduled" | "publishing" | "published" | "missed" | "failed" | "cancelled";
  readonly title: string;
};

/** Which writes the side behind the screen can do; a false one draws its control with the side's sentence. */
export type CanvasCaps = {
  readonly verdicts: boolean;
  readonly notes: boolean;
  readonly steer: boolean;
  /** The reel → production → calendar chain (docs/scout-canvas-port.md Phase 4). */
  readonly audio: boolean;
  readonly dispatch: boolean;
};

export type CanvasView = {
  readonly graph: ScoutGraph;
  readonly channels: readonly CanvasChannel[];
  /** By graph node id. */
  readonly media: Readonly<Record<string, CanvasMedia>>;
  readonly notes: readonly ScoutNote[];
  readonly goal: RoundGoal;
  /** By graph node id (reels and reel cuts only). */
  readonly audio: Readonly<Record<string, ReelAudio>>;
  readonly slots: readonly CanvasSlot[];
  /** The calendar's day zero (YYYY-MM-DD, the server's today). */
  readonly today: string;
  /** The advisory split the steer holds (percent per audience), absent when none is set. */
  readonly split?: Readonly<Record<string, number>>;
  readonly caps: CanvasCaps;
  /** Why a capability is off, in the side's own words, by capability. */
  readonly refusals: Readonly<Partial<Record<keyof CanvasCaps, string>>>;
  /** The data reels this device holds (the /reels store's rows, read through its port at the page). */
  readonly reels?: readonly CanvasReel[];
  /** Kept Suno songs waiting at Mastering (spark song-genre-and-mp3), read through the canvas port at the page. */
  readonly songs?: readonly CanvasSong[];
  /** The decision stories the side holds (spark games S2 WP7), read through the /games port at the page. */
  readonly games?: readonly CanvasGame[];
};

/** A kept Suno song as the canvas files it: lib/suno/types.ts SongAwaitingMaster plus the house genre its lane holds
 *  (null when the clip has no genre lane). `takeId` is non-null once an mp3 is attached. */
export type CanvasSong = SongAwaitingMaster & { readonly genre: string | null; readonly lyrics?: string };

/** Set a song's house genre (the canvas lane, free text, 1-40 chars) and its release genre (one of GENRES). */
export type SongGenreInput = { readonly clipId: string; readonly genre: string; readonly releaseGenre: string };
/** Copy a local audio file (mp3 | wav | flac) into the sound store as the song's take, measured, linked to the Suno song. */
export type SongAttachInput = { readonly clipId: string; readonly path: string };
/** Spark audio-compose-unify WP3b: a song as the shared Edit modal reads it (lib/sound/trackFacts.ts), with the house
 *  genres in use to choose from. */
export type SongFactsRead = { readonly facts: TrackFacts; readonly houseGenres: readonly string[] };
/** A save answers the facts as they now read, and the song row as the canvas lays it (null: no longer waiting). */
export type SongSaved = { readonly facts: TrackFacts; readonly song: CanvasSong | null };
export type SongSaveInput = { readonly clipId: string; readonly patch: TrackFactsPatch };

/** A data reel on this device as the canvas files it: the /reels row (stage, poster, the film's frames). */
export type CanvasReel = Pick<ReelRow, "slug" | "title" | "hook" | "stage" | "poster" | "strip" | "seconds" | "updatedAt" | "last">;

/** One verdict on one node; the server finds its packet and its cells. */
export type VerdictInput = { readonly node: string; readonly verdict: Verdict | null; readonly reasons: readonly string[]; readonly note?: string };

/** What a commit did, per packet. */
export type CommitDone = { readonly packets: readonly { readonly packet: string; readonly kept: number; readonly rejected: number }[] };

export type CanvasPort = {
  /** Verdicts, grouped by packet on the server (the Board's patch, one packet per call). */
  readonly verdicts: (input: { readonly changes: readonly VerdictInput[] }) => Promise<ActionResult<{ readonly packets: readonly string[] }>>;
  /** The Board's undo on one packet: the last change goes. */
  readonly undo: (input: { readonly packet: string }) => Promise<ActionResult<{ readonly packet: string }>>;
  /** Preview then commit each packet, undecided cells left for a remainder packet. */
  readonly commit: (input: { readonly packets: readonly string[] }) => Promise<ActionResult<CommitDone>>;
  readonly note: (input: { readonly kind: AnchorKind; readonly key: string; readonly name: string; readonly text: string; readonly stance: Stance }) => Promise<ActionResult<{ readonly notes: readonly ScoutNote[] }>>;
  readonly unnote: (input: { readonly id: string }) => Promise<ActionResult<{ readonly notes: readonly ScoutNote[] }>>;
  readonly goal: (input: RoundGoal) => Promise<ActionResult<{ readonly goal: RoundGoal }>>;
  readonly pause: (input: { readonly ref: string; readonly paused: boolean }) => Promise<ActionResult<{ readonly paused: readonly string[] }>>;
  readonly split: (input: { readonly audience: Readonly<Record<string, number>> }) => Promise<ActionResult<{ readonly split: Readonly<Record<string, number>> }>>;
  /**
   * One step of the reels' road (tables.ts CHAIN) on each named reel: `brief` drafts, `decide` records the choice,
   * `run` generates and lays the cut (and slots it when `toCalendar`), `schedule` slots a laid cut, `move` / `cancel` /
   * `publish` act on a slot. Answers with the reels' audio and the slots as they now stand.
   */
  readonly audio: (input: AudioInput) => Promise<ActionResult<AudioState>>;
  /** The production basin (spark character-cores): the productions the canvas drives, as graphs. */
  readonly productions: () => Promise<ActionResult<{ readonly productions: readonly Production[] }>>;
  /** The character cores a production can cast. */
  readonly cores: () => Promise<ActionResult<{ readonly cores: readonly CoreRef[] }>>;
  /** A swap's preview: 2-3 frames redrawn with the new core, what it would make stale, and the redo it would queue. */
  readonly swapPreview: (input: SwapInput) => Promise<ActionResult<SwapPreview>>;
  /** Accept the swap: the cast changes, everything downstream goes stale, the redo queues. */
  readonly swapAccept: (input: SwapInput) => Promise<ActionResult<{ readonly production: Production }>>;
  /** A verdict on one node of a production's review round (timeline or gallery), with reasons and a note. */
  readonly productionVerdict: (input: ProductionVerdictInput) => Promise<ActionResult<{ readonly production: Production }>>;
  /** A song's genres (spark song-genre-and-mp3): answers the song as it now stands. */
  readonly songGenre: (input: SongGenreInput) => Promise<ActionResult<{ readonly song: CanvasSong }>>;
  /** Attach a local audio file as the song's take: answers the song with its `takeId`, or the sidecar's sentence. */
  readonly songAttach: (input: SongAttachInput) => Promise<ActionResult<{ readonly song: CanvasSong }>>;
  /** Spark audio-compose-unify WP3b - the shared track menu's acts on a song: its facts, a save, Delete and its Undo. */
  readonly songFacts: (input: { readonly clipId: string }) => Promise<ActionResult<SongFactsRead>>;
  readonly songSave: (input: SongSaveInput) => Promise<ActionResult<SongSaved>>;
  readonly songArchive: (input: { readonly clipId: string }) => Promise<ActionResult<{ readonly clipId: string }>>;
  readonly songRestore: (input: { readonly clipId: string }) => Promise<ActionResult<{ readonly clipId: string }>>;
  /** Reject a device reel (/reels' own act, lib/reel/reject.ts): its prompts kept, its media freed; `dry` counts. */
  readonly rejectReel: (input: { readonly slug: string; readonly reason?: string; readonly dry?: boolean }) => Promise<ActionResult<RejectReport>>;
};

export type SwapInput = { readonly production: string; readonly core: string };
export type ProductionVerdictInput = { readonly production: string; readonly node: string; readonly verdict: "keep" | "reject" | null; readonly reasons: readonly string[]; readonly note?: string };

export type AudioInput =
  | { readonly verb: "brief"; readonly nodes: readonly string[] }
  | { readonly verb: "decide"; readonly node: string; readonly decision: Decision }
  | { readonly verb: "run"; readonly nodes: readonly string[]; readonly toCalendar: boolean; readonly cadence: number }
  | { readonly verb: "schedule"; readonly nodes: readonly string[]; readonly cadence: number }
  | { readonly verb: "move"; readonly slot: string; readonly by: number }
  | { readonly verb: "cancel"; readonly slot: string }
  | { readonly verb: "publish"; readonly slot: string };

export type AudioState = { readonly audio: Readonly<Record<string, ReelAudio>>; readonly slots: readonly CanvasSlot[] };
