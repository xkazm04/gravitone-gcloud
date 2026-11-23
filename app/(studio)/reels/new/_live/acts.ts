"use server";

// THE NEW-REEL CONVERSATION'S SERVER ACTIONS (WP-C): the shared chat's three acts (app/_server/chat/acts.ts) over the
// `reels-new` surface and its user-turn door, and the moodboard's launch. The page hands them to the islands as
// props; the agent answers over the MCP door (app/_server/mcp/tools/reelChat.ts). The reel itself is made by the
// idea form's act (../../_actions/create.ts createReelAction), the same one a hand-filled card presses.
//
// THE MOODBOARD IS RECEIPT -> CONFIRM (lib/producers/reelMoodboard.ts): without a token the act answers the receipt;
// the card shows it and the confirm carries the token back. The thread is the current one, read here, never taken
// from the browser. A launched job is driven in this process at once (the operator runs no worker today); the
// lane's lease keeps a worker that does run from taking it a second time.
import { z } from "zod";

import { ok, type Result } from "@gt/domain/errors";
import { dryOnlyFrom } from "@gt/kernel/dryrun";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import { action } from "../../../../_server/action.ts";
import { chatServerActs } from "../../../../_server/chat/acts.ts";
import { appendDraft, currentThread, latestDraft } from "../../../../../lib/chat/relay.ts";
import { kernel, storeLocation } from "../../../../../lib/kernelStore.ts";
import { actorOf } from "../../../../../lib/principal.ts";
import { MOODBOARD_TECHNIQUES, TRANSCRIPT_MAX } from "../../../../../lib/reel/moodboard.ts";
import { driveMoodboardJob, launchMoodboard, type MoodboardLaunch } from "../../../../../lib/producers/reelMoodboard.ts";
import type { ChatPresence, SayFiled } from "../../../_chat/wire.ts";
import { parseReelDraft, parseReelUserTurn } from "../_agent/door.ts";
import { REEL_CHAT, type Draft, type ReelChatThread, type ReelChatTurn, type UserTurn } from "../_agent/kinds.ts";

const acts = chatServerActs<UserTurn, ReelChatTurn>(REEL_CHAT, "reel chat", parseReelUserTurn);

const moodboardInput = z.strictObject({
  draft: z.strictObject({ title: z.string().max(200), hook: z.string().max(200), path: z.string().max(4000), transcript: z.string().max(TRANSCRIPT_MAX).optional() }),
  technique: z.enum(MOODBOARD_TECHNIQUES).optional(),
  proposal: z.string().regex(/^[a-z0-9-]{1,64}$/).optional(),
  token: z.string().min(1).max(400).optional(),
});

const moodboard = action("reel moodboard", moodboardInput, async (i, who): Promise<Result<MoodboardLaunch>> => {
  const k = kernel();
  if (!k.ok) return k;
  const store = k.value.store;
  const actor = actorOf(who);
  const thread = currentThread(store, REEL_CHAT, actor);
  if (!thread.ok) return thread;
  const dryOnly = dryOnlyFrom(process.env);
  const r = launchMoodboard({
    thread: thread.value,
    draft: i.draft,
    ...(i.technique === undefined ? {} : { technique: i.technique }),
    ...(i.proposal === undefined ? {} : { proposal: i.proposal }),
    ...(i.token === undefined ? {} : { token: i.token }),
    mode: dryOnly ? "dry" : "live",
    actor,
    dryOnly,
    store,
  });
  if (!r.ok) return r;
  if (r.value.kind === "launched") {
    const jobId = r.value.jobId;
    // Not awaited: three image turns are minutes, and the page hears the image turn on the ledger feed.
    void driveMoodboardJob(store, storeLocation(), jobId, { dryOnly }).then(
      (d) => (d.ok ? undefined : console.error(`reel moodboard ${jobId}: ${d.error.message}`)),
      (x: unknown) => console.error(`reel moodboard ${jobId}: ${x instanceof Error ? x.message : String(x)}`),
    );
  }
  return ok(r.value);
});

export type MoodboardActInput = z.input<typeof moodboardInput>;

// The card's hand edits, saved on their own (debounced by the page) as `reel-chat.draft` on the current thread, so a
// reload shows them though no turn carried them; the next turn's `here` carries the card as usual.
const draftSave = action("reel draft save", z.strictObject({ id: z.string().regex(/^[a-z0-9-]{1,64}$/), at: z.iso.datetime({ offset: true }), draft: z.unknown() }), async (i, who): Promise<Result<{ readonly seq: number }>> => {
  const k = kernel();
  if (!k.ok) return k;
  const actor = actorOf(who);
  const thread = currentThread(k.value.store, REEL_CHAT, actor);
  if (!thread.ok) return thread;
  const d = parseReelDraft(i.draft);
  if (!d.ok) return d;
  return appendDraft(k.value.store, REEL_CHAT, { thread: thread.value, id: i.id, at: i.at, draft: d.value }, actor);
});

const draftRead = action("reel draft read", z.strictObject({}), async (_i, who): Promise<Result<{ readonly at: string; readonly draft: Draft } | null>> => {
  const k = kernel();
  if (!k.ok) return k;
  const thread = currentThread(k.value.store, REEL_CHAT, actorOf(who));
  if (!thread.ok) return thread;
  const held = latestDraft(k.value.store, REEL_CHAT, thread.value);
  if (!held.ok) return held;
  if (held.value === null) return ok(null);
  // A card that no longer reads (the door tightened since) is no card: the thread's own stands.
  const d = parseReelDraft(held.value.draft);
  return ok(d.ok ? { at: held.value.at, draft: d.value } : null);
});

export async function reelDraftSaveAct(input: { readonly id: string; readonly at: string; readonly draft: Draft }): Promise<ActionResult<{ readonly seq: number }>> {
  return draftSave(input);
}

export async function reelDraftReadAct(): Promise<ActionResult<{ readonly at: string; readonly draft: Draft } | null>> {
  return draftRead({});
}

export async function reelChatSayAct(input: { readonly turn: unknown }): Promise<ActionResult<SayFiled>> {
  return acts.say(input);
}

export async function reelChatThreadAct(input: { readonly after?: number }): Promise<ActionResult<ReelChatThread & { readonly presence: ChatPresence }>> {
  return acts.thread(input);
}

export async function reelChatNewThreadAct(): Promise<ActionResult<{ readonly thread: string }>> {
  return acts.fresh();
}

export async function reelMoodboardAct(input: MoodboardActInput): Promise<ActionResult<MoodboardLaunch>> {
  return moodboard(input);
}
