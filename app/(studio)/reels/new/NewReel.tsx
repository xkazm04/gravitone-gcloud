"use client";

// /reels/new (WP-C, 2026-11-22: "chat with LLM engine about next idea, execution, exchange image concepts before
// approving going fully to next Reel project"): the conversation with an outside agent (`/reel-agent`, over the MCP
// door) beside the draft card its proposals fill. The card is still the person's to fill by hand; until they touch
// it, it is the card the thread last carried. Every act a proposal runs is a Server Action the server parent hands
// down: the shared chat's three, the moodboard's launch, and the idea form's create.

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import type { ActionResult } from "../../../_server/actionCore.ts";
import type { ChatSource } from "../../_chat/useChatThread.ts";
import { draftOfThread, imageSrc, slugShown } from "./_agent/draft.ts";
import { FIXTURE_IMAGE_SRC } from "./_agent/fixtureThread.ts";
import type { Draft, MoodImage } from "./_agent/kinds.ts";
import { DraftCard } from "./_card/DraftCard.tsx";
import { Conversation } from "./_chat/Conversation.tsx";
import type { MoodboardFn, ReelCtx } from "./_chat/ctx.ts";
import { useReelThread, type ReelChatActs } from "./_chat/useReelThread.ts";
import s from "./NewReel.module.css";

type Create = (input: { readonly slug: string; readonly title: string; readonly hook: string; readonly path: string }) => Promise<ActionResult<{ readonly slug: string }>>;

export type NewReelActs = ReelChatActs & { readonly create: Create; readonly moodboard: MoodboardFn };

const blobSrc = (img: MoodImage): string => imageSrc(img, 640);
const fixtureSrc = (img: MoodImage): string => FIXTURE_IMAGE_SRC[img.sha] ?? blobSrc(img);

export function NewReel({ source, acts }: { readonly source: ChatSource; readonly acts: NewReelActs }) {
  const router = useRouter();
  const chatActs = useMemo<ReelChatActs>(() => ({ say: acts.say, thread: acts.thread, fresh: acts.fresh }), [acts.say, acts.thread, acts.fresh]);
  const thread = useReelThread(source, chatActs);
  const [own, setOwn] = useState<Draft | null>(null);
  const draft = own ?? draftOfThread(thread.turns);
  const { create: createAct } = acts;

  const create = useCallback(
    async (d: Draft): Promise<string | null> => {
      const r = await createAct({ slug: slugShown(d), title: d.title, hook: d.hook, path: d.path });
      if (!r.ok) return r.error.error;
      router.push(`/reels/${encodeURIComponent(r.value.slug)}`);
      return null;
    },
    [createAct, router],
  );

  const ctx: ReelCtx = { thread, draft, setDraft: setOwn, srcOf: source === "fixture" ? fixtureSrc : blobSrc, moodboard: acts.moodboard, create };

  return (
    <main className={s.page}>
      <h1 className={s.title}>New reel</h1>
      <div className={s.split}>
        <Conversation ctx={ctx} />
        <DraftCard ctx={ctx} />
      </div>
    </main>
  );
}
