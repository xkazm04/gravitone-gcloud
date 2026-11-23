// THE CONVERSATION WIRE every chat surface shares (moved from app/(studio)/_chat/wire.ts, spark audio-compose-unify
// S3 WP0, so lib/chat - the relay and the agent's inbox - reads it without importing app/: tests/golden-path/
// no-app-imports). Client-safe and zod-free; app/(studio)/_chat/wire.ts re-exports it for the screens.
// THE STUDIO'S CONVERSATIONS WITH AN OUTSIDE AGENT - the wire every chat surface shares, client-safe and zod-free.
// Lifted from the scout canvas (spark canvas-agent) when /reels/new became its second surface (2026-11-22, WP-C): a
// person's line is a `<surface>.say` ledger event, an agent's answer a `<surface>.turn`, a new thread a
// `<surface>.thread`, each under its surface's own subject kind, so two surfaces never read each other's threads.
//
// What is shared is the frame: a turn's id, who, when, the answer to a proposal, the thread as the column folds it.
// What a surface's turns HOLD - its `here` (the view only the browser has), its piece kinds, its proposal verbs and
// any view ops - is the surface's own wire (app/(studio)/scout/canvas/_agent/kinds.ts, app/(studio)/reels/new/_agent/
// kinds.ts). The ledger relay and the agent's inbox are lib/chat/ (a worker's job files through them too), the
// Server Actions and presence app/_server/chat/, the client thread ./useChatThread.ts.

/** Every surface a conversation lives on. */
export const CHAT_SURFACE_IDS = ["canvas", "reels-new"] as const;
export type ChatSurfaceId = (typeof CHAT_SURFACE_IDS)[number];

/** Where one surface's conversation lives in the ledger, and whose token says an agent listens. */
export type ChatSurface = {
  readonly id: ChatSurfaceId;
  /** `draft`: the surface keeps a card the person edits by hand, saved on its own between turns (reels-new). */
  readonly events: { readonly say: string; readonly turn: string; readonly thread: string; readonly draft?: string };
  readonly lane: string;
  /** The subject every event of this surface names: one conversation thread. */
  readonly subjectKind: string;
  /** A minted thread id starts `<prefix>-`. */
  readonly threadPrefix: string;
  /** The live feed's family: every event type above starts `<family>.`. */
  readonly family: string;
  /** The act token whose recent use reads as "listening": its env override and its default name. */
  readonly token: { readonly env: string; readonly name: string };
};

export const CHAT_SURFACES = {
  // The canvas's ledger shapes, exactly as they were filed before the lift: a canvas thread already in the ledger
  // reads back unchanged.
  canvas: {
    id: "canvas",
    events: { say: "canvas.say", turn: "canvas.turn", thread: "canvas.thread" },
    lane: "scout",
    subjectKind: "canvas-thread",
    threadPrefix: "cv",
    family: "canvas",
    token: { env: "GRAVITONE_CANVAS_AGENT_TOKEN_NAME", name: "canvas-agent" },
  },
  "reels-new": {
    id: "reels-new",
    events: { say: "reel-chat.say", turn: "reel-chat.turn", thread: "reel-chat.thread", draft: "reel-chat.draft" },
    lane: "reel",
    subjectKind: "reel-chat-thread",
    threadPrefix: "rn",
    family: "reel-chat",
    token: { env: "GRAVITONE_REEL_AGENT_TOKEN_NAME", name: "reel-agent" },
  },
} as const satisfies { readonly [K in ChatSurfaceId]: ChatSurface & { readonly id: K } };

/** Whether an agent is listening: its act token was used in the last 90 s (the /audio presence rule). */
export type ChatPresence = "listening" | "nobody";

/** What became of a proposal: the person's press, relayed so the agent sees it. */
export type Answer = { readonly proposal: string; readonly outcome: "accepted" | "dismissed" | "failed"; readonly error?: string };

/** A person's turn on a surface whose `here` is H. Absent values are OMITTED, never null. */
export type UserTurnOf<H> = {
  readonly id: string;
  readonly from: "user";
  /** ISO time. */
  readonly at: string;
  readonly text?: string;
  readonly here: H;
  readonly answer?: Answer;
};

/** An agent's turn: pieces of kind P, and (on a surface that has them) view ops V, applied once on arrival. */
export type AgentTurnOf<P, V = never> = {
  readonly id: string;
  readonly from: "agent";
  readonly at: string;
  /** The user turn this answers. */
  readonly replyTo?: string;
  readonly pieces: readonly P[];
  readonly view?: readonly V[];
};

/** The frame every turn has, whatever its surface: what the relay files and folds. */
export type AnyTurn = { readonly id: string; readonly from: "user" | "agent"; readonly at: string; readonly text?: string; readonly answer?: Answer };

/** What a door cut from an agent turn, by position, so the agent can fix it next turn. */
export type Dropped = { readonly at: string; readonly reason: string };

/** One thread as a column folds it from the ledger. */
export type ChatThread<T> = { readonly id: string; readonly turns: readonly T[]; readonly head: number };

/** A thread read with whether anyone is listening: what a surface's thread action answers. */
export type ChatRead<T> = ChatThread<T> & { readonly presence: ChatPresence };

/** What filing a turn answered. */
export type SayFiled = { readonly thread: string; readonly turnId: string; readonly seq: number; readonly appended: boolean };
