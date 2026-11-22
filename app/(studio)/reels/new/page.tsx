// /reels/new - a reel from its idea, talked through with an outside agent first (spark reel-studio WP4; WP-C,
// 2026-11-22). A static segment, so it wins over `[slug]`. The server parent hands every act to the island as a prop:
// the conversation's three (./_live/acts.ts), the moodboard's launch, and the idea form's create. The fixture side
// (GRAVITONE_PRODUCE_SIDE=fixture), or `?chat=fixture`, shows the scripted thread (./_agent/fixtureThread.ts), the
// specimen cx captures as `reels-new`.
import type { Metadata } from "next";

import { createReelAction } from "../_actions/create.ts";
import { SIDE } from "../_port/port.ts";
import { reelChatNewThreadAct, reelChatSayAct, reelChatThreadAct, reelDraftReadAct, reelDraftSaveAct, reelMoodboardAct } from "./_live/acts.ts";
import { NewReel } from "./NewReel.tsx";

export const metadata: Metadata = { title: "Gravitone · New reel" };

export default async function NewReelPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const chat = (await searchParams)["chat"];
  const source = SIDE === "fixture" || chat === "fixture" ? "fixture" : "live";
  return <NewReel source={source} acts={{ say: reelChatSayAct, thread: reelChatThreadAct, fresh: reelChatNewThreadAct, create: createReelAction, moodboard: reelMoodboardAct, saveDraft: reelDraftSaveAct, readDraft: reelDraftReadAct }} />;
}
