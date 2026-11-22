// THE DRAFT CARD'S PURE RULES (WP-C): an accepted `draft` proposal applied to the card, the card a thread last left
// (the person's newest turn carries it as `here.draft`, a hand-saved card newer than it wins), the newest moodboard, and the idea's own judgement - the
// server's parseIdea (lib/reel/state.ts), so the card refuses in the sentence createReel would.

import { parseIdea } from "../../../../../lib/reel/state.ts";
import { slugOf } from "../slug.ts";
import { EMPTY_DRAFT, type AgentTurn, type Draft, type DraftInput, type MoodImage, type ReelChatTurn } from "./kinds.ts";

/** The card with a draft proposal's input applied: title, hook and path replaced; slug, plan, gate and transcript when it names them. */
export function applyDraft(card: Draft, input: DraftInput): Draft {
  const { pick } = card;
  return {
    title: input.title,
    hook: input.hook,
    path: input.path,
    slug: input.slug ?? card.slug,
    ...(input.plan !== undefined ? { plan: input.plan } : card.plan !== undefined ? { plan: card.plan } : {}),
    ...(input.gate !== undefined ? { gate: input.gate } : card.gate !== undefined ? { gate: card.gate } : {}),
    ...(input.transcript !== undefined ? { transcript: input.transcript } : card.transcript !== undefined ? { transcript: card.transcript } : {}),
    ...(pick === undefined ? {} : { pick }),
  };
}

/** The idea's refusal in parseIdea's own words, or null when createReel would take it. */
export function ideaRefusal(card: Draft): string | null {
  const p = parseIdea({ title: card.title, hook: card.hook, path: card.path });
  return typeof p === "string" ? p : null;
}

/** The slug the folder takes: the card's own, else the title's. */
export const slugShown = (card: Draft): string => (card.slug.trim() === "" ? slugOf(card.title) : card.slug.trim());

/** The card as the thread last left it: the person's newest turn's `here`. */
export function draftOfThread(turns: readonly ReelChatTurn[]): Draft {
  return lastCardOf(turns)?.draft ?? EMPTY_DRAFT;
}

/** The person's newest turn's card and its instant, or null before their first turn. */
function lastCardOf(turns: readonly ReelChatTurn[]): { readonly at: string; readonly draft: Draft } | null {
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t?.from === "user") return { at: t.at, draft: t.here.draft };
  }
  return null;
}

/** The card a page opens on: the hand-saved card (`reel-chat.draft`) when it is newer than the person's last turn,
 *  else that turn's. ISO instants compare as text. */
export function openingDraft(turns: readonly ReelChatTurn[], saved: { readonly at: string; readonly draft: Draft } | null): Draft {
  const last = lastCardOf(turns);
  if (saved !== null && (last === null || saved.at > last.at)) return saved.draft;
  return last?.draft ?? EMPTY_DRAFT;
}

/** The newest moodboard in the thread: its images and its job. */
export function latestMoodboard(turns: readonly ReelChatTurn[]): { readonly images: readonly MoodImage[]; readonly job: string } | null {
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t?.from !== "agent") continue;
    const pieces = (t as AgentTurn).pieces;
    for (let j = pieces.length - 1; j >= 0; j--) {
      const piece = pieces[j];
      if (piece?.kind === "image" && piece.images.length > 0) return { images: piece.images, job: piece.job };
    }
  }
  return null;
}

/** An image's address in the kernel's blob store, at a grid's width when one is asked. */
export const imageSrc = (img: MoodImage, w?: 320 | 640 | 1280): string => `/api/blob/${img.sha}?type=${encodeURIComponent(img.mime)}${w === undefined ? "" : `&w=${w}`}`;

/** Two picks are one image. */
export const samePick = (a: MoodImage | undefined, b: MoodImage): boolean => a !== undefined && a.sha === b.sha;
