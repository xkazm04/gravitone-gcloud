// THE CANVAS CONVERSATION'S WIRE - client-safe and zod-free (spark canvas-agent). An outside agent (Claude Code's
// `/canvas-agent`) reads the person's messages over the MCP door and answers with a turn the canvas renders in its
// right-hand column. Its view ops apply in the browser (they move nothing but the camera and the panels); every
// write is a proposal the person accepts, which runs the screen's own act. The zod door is ./door.ts; the place
// resolver both sides use is ./place.ts. Absent values: an optional key is OMITTED, never null - except
// `Here.sel: null`, which says nothing is selected.

import type { BlockKind, Lens, LevelIx } from "../_canvas/tables.ts";
import type { CanvasPort } from "../_port/contract.ts";

/* ── the ledger ──────────────────────────────────────────────────────────── */

export const CANVAS_EVENTS = { say: "canvas.say", turn: "canvas.turn", thread: "canvas.thread" } as const;
export type CanvasEventType = (typeof CANVAS_EVENTS)[keyof typeof CANVAS_EVENTS];
export const CANVAS_LANE = "scout";
/** The subject every canvas event names: one conversation thread. */
export const CANVAS_SUBJECT_KIND = "canvas-thread";

/* ── places ──────────────────────────────────────────────────────────────── */

export const PLACE_TYPES = ["basin", "prov", "bundle", "river", "town", "port", "item", "ship"] as const;
export type PlaceType = (typeof PLACE_TYPES)[number];
/** A place on the map by its scene key (./place.ts `placeKey` spells it); resolved against the live scene, never trusted. */
export type PlaceRef = { readonly type: PlaceType; readonly id: string };

/* ── what the browser tells the agent ────────────────────────────────────── */

export const SURFACE_KINDS = ["gallery", "audio", "brief", "street", "timeline"] as const;
export type SurfaceKind = (typeof SURFACE_KINDS)[number];

/** The view as the person sees it when they send: the /audio `mix` precedent for state only the browser holds. */
export type Here = {
  readonly level: LevelIx;
  readonly cam: { readonly x: number; readonly y: number; readonly z: number };
  readonly sel: PlaceRef | null;
  readonly sheet: boolean;
  readonly lens: Lens;
  readonly surface?: SurfaceKind;
  /** The production a street surface shows. */
  readonly production?: string;
};

/* ── view ops: applied by the browser, free ──────────────────────────────── */

export const VIEW_OPS = ["locate", "level", "home", "zoom", "lens", "find", "surface", "close", "blocker", "node", "tray", "swap-preview"] as const;
export type ViewOpName = (typeof VIEW_OPS)[number];

export type ViewOp =
  /** Fly to a place; `sheet` opens its sheet too. */
  | { readonly op: "locate"; readonly place: PlaceRef; readonly sheet?: boolean }
  | { readonly op: "level"; readonly level: LevelIx }
  | { readonly op: "home" }
  /** Zoom by a factor, 0.25..4. */
  | { readonly op: "zoom"; readonly by: number }
  /** A lens on the map; omitted `lens` clears it. */
  | { readonly op: "lens"; readonly lens?: Exclude<Lens, null> }
  | { readonly op: "find"; readonly q: string }
  /** Open a surface: gallery/audio over a place (and a blocker kind), the brief desk, a production's street, or a pipeline's timeline (its item). */
  | { readonly op: "surface"; readonly surface: SurfaceKind; readonly place?: PlaceRef; readonly block?: BlockKind; readonly production?: string }
  /** Close the surface, the sheet, or both. */
  | { readonly op: "close"; readonly what: "surface" | "sheet" | "all" }
  /** The next (1) or previous (-1) blocking point. */
  | { readonly op: "blocker"; readonly dir: 1 | -1 }
  /** A production node's overlay on the street; omitted `node` closes it. */
  | { readonly op: "node"; readonly production: string; readonly node?: string }
  | { readonly op: "tray"; readonly open: boolean }
  /** A swap's preview: computed locally, it writes nothing (accepting it is a proposal). */
  | { readonly op: "swap-preview"; readonly production: string; readonly core: string };

/* ── proposals: the person accepts, the screen's act runs ────────────────── */

/** Every port write an agent may propose. The reads (`productions`, `cores`) and `swapPreview` (a view op) are not proposals. */
export const PROPOSAL_VERBS = ["verdicts", "undo", "commit", "note", "unnote", "goal", "pause", "split", "audio", "swapAccept", "productionVerdict"] as const satisfies readonly (keyof CanvasPort)[];
export type ProposalVerb = (typeof PROPOSAL_VERBS)[number];

/** One proposed write: `input` is exactly what the port verb takes (parsed by ../_port/inputs.ts PORT_INPUTS[verb]). */
export type Proposal = { readonly [V in ProposalVerb]: { readonly id: string; readonly verb: V; readonly input: Parameters<CanvasPort[V]>[0]; readonly why: string } }[ProposalVerb];

/** A proposal that may spend: the person's press, priced by the screen as today. */
export const SPENDS = (p: Proposal): boolean => p.verb === "audio" && p.input.verb === "run";

/* ── reply pieces ────────────────────────────────────────────────────────── */

export const TALLY_METRICS = ["state-by-channel", "state-by-basin", "blockers-by-kind", "kept-by-night"] as const;
export type TallyMetric = (typeof TALLY_METRICS)[number];
/** A tally's rows: computed by the server from the live scene when the turn is filed, never written by the model. */
export type TallyRow = { readonly label: string; readonly cells: readonly { readonly key: string; readonly n: number }[] };

export const PIECE_KINDS = ["text", "places", "media", "tally", "proposal"] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];

export type Piece =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "places"; readonly places: readonly PlaceRef[] }
  /** Graph node ids whose media the strip shows. */
  | { readonly kind: "media"; readonly nodes: readonly string[] }
  /** `rows` is the server's; an agent sends only `metric` (and a `scope` place to narrow it). */
  | { readonly kind: "tally"; readonly metric: TallyMetric; readonly scope?: PlaceRef; readonly rows?: readonly TallyRow[] }
  | { readonly kind: "proposal"; readonly proposal: Proposal };

/* ── turns ───────────────────────────────────────────────────────────────── */

/** What became of a proposal: the person's press, relayed so the agent sees it. */
export type Answer = { readonly proposal: string; readonly outcome: "accepted" | "dismissed" | "failed"; readonly error?: string };

export type UserTurn = {
  readonly id: string;
  readonly from: "user";
  /** ISO time. */
  readonly at: string;
  readonly text?: string;
  readonly here: Here;
  readonly answer?: Answer;
};

export type AgentTurn = {
  readonly id: string;
  readonly from: "agent";
  readonly at: string;
  /** The user turn this answers. */
  readonly replyTo?: string;
  readonly pieces: readonly Piece[];
  /** Applied once, in order, when this page first sees the turn. */
  readonly view?: readonly ViewOp[];
};

export type CanvasTurn = UserTurn | AgentTurn;

/** What the door cut from an agent turn, by position, so the agent can fix it next turn. */
export type Dropped = { readonly at: string; readonly reason: string };

/** One thread as the column folds it from the ledger. */
export type CanvasThread = { readonly id: string; readonly turns: readonly CanvasTurn[]; readonly head: number };

/* ── parity: every actionable UI op names its agent path ─────────────────── */

export type AgentPath =
  | { readonly view: ViewOpName }
  | { readonly proposal: ProposalVerb }
  /** A read op of the gt_canvas family (view, inbox). */
  | { readonly read: string }
  | { readonly exempt: string };

/**
 * The canvas's actionable UI ops and how an agent reaches each. Keyed `<keymap mode>:<verb>` for every
 * canvasBindings row (packages/ui/src/keymap/canvasBindings.ts), and `ui:<name>` for a control with no key.
 * tests/next-server/canvas-parity.test.ts holds it: every binding has a row, every PROPOSAL_VERBS and VIEW_OPS entry
 * is reached by some row, and an exemption carries its reason.
 */
export const CANVAS_UI_OPS: Readonly<Record<string, AgentPath>> = {
  "canvas:level": { view: "level" },
  "canvas:zoom-in": { view: "zoom" },
  "canvas:zoom-out": { view: "zoom" },
  "canvas:home": { view: "home" },
  "canvas:pan": { view: "locate" },
  "canvas:next-block": { view: "blocker" },
  "canvas:prev-block": { view: "blocker" },
  "canvas:triage": { view: "surface" },
  "canvas:audio": { view: "surface" },
  "canvas:note": { proposal: "note" },
  "canvas:pause": { proposal: "pause" },
  "canvas:brief": { view: "surface" },
  "canvas:find": { view: "find" },
  "canvas:cores": { view: "tray" },
  "canvas:keys": { exempt: "the keymap sheet is a reference for hands on the keyboard" },
  "canvas:up": { view: "close" },
  "canvas:leave-field": { exempt: "leaves a text field; the agent has no focus" },
  "canvas.desk:run": { proposal: "audio" },
  "canvas.desk:close": { view: "close" },
  "canvas-gallery:keep": { proposal: "verdicts" },
  "canvas-gallery:reject": { proposal: "verdicts" },
  "canvas-gallery:reason": { proposal: "verdicts" },
  "canvas-gallery:next": { exempt: "gallery cursor; the agent names items directly" },
  "canvas-gallery:prev": { exempt: "gallery cursor; the agent names items directly" },
  "canvas-gallery:row-down": { exempt: "gallery cursor; the agent names items directly" },
  "canvas-gallery:row-up": { exempt: "gallery cursor; the agent names items directly" },
  "canvas-gallery:open": { view: "surface" },
  "canvas-gallery:note": { proposal: "verdicts" },
  "canvas-gallery:undo": { proposal: "undo" },
  "canvas-gallery:commit": { proposal: "commit" },
  "canvas-gallery:play": { exempt: "video transport is the person's ear and eye" },
  "canvas-gallery:up": { view: "close" },
  "canvas-gallery:leave-field": { exempt: "leaves a text field; the agent has no focus" },
  "ui:drag-pan": { view: "locate" },
  "ui:wheel-zoom": { view: "zoom" },
  "ui:select": { view: "locate" },
  "ui:hover": { exempt: "a tip under the pointer; the agent reads gt_canvas view" },
  "ui:context-menu": { exempt: "a menu of acts that each have their own row" },
  "ui:minimap": { view: "locate" },
  "ui:crumbs": { view: "locate" },
  "ui:lens": { view: "lens" },
  "ui:follow-top": { view: "locate" },
  "ui:projection": { exempt: "illustrative assumptions held in the browser only" },
  "ui:unnote": { proposal: "unnote" },
  "ui:goal": { proposal: "goal" },
  "ui:split": { proposal: "split" },
  "ui:dispatch": { exempt: "disabled: no port verb (caps.dispatch false)" },
  "ui:copy-command": { exempt: "the clipboard is the person's" },
  "ui:audio-brief": { proposal: "audio" },
  "ui:audio-decide": { proposal: "audio" },
  "ui:audio-slot": { proposal: "audio" },
  "ui:street-node": { view: "node" },
  "ui:swap-preview": { view: "swap-preview" },
  "ui:swap-accept": { proposal: "swapAccept" },
  "ui:keep-cast": { view: "tray" },
  "ui:take-verdict": { proposal: "productionVerdict" },
  "ui:toast-dismiss": { exempt: "a toast is the person's notice" },
  "ui:scene": { read: "view" },
};
