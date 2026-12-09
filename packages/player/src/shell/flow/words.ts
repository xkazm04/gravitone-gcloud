import type { EndingKind } from "@gt/domain/game";

import { actWord, KIND_NAMES } from "../../words.ts";

import type { FlowNode } from "./layout.ts";

// THE FLOWCHART PAGE'S WORDS (spark game-mechanics WP-3): names and states, never a sentence about the page.

export const FLOW_SAY = { name: "Routes", playFrom: "Play from here", back: "Back", unseen: "Not seen", endings: "endings", ending: "Ending" } as const;

const kindWord = (k: EndingKind): string => KIND_NAMES[k];

/** What a screen reader says of a node: act, place, title, ending; an unseen one only its act and that it is an ending. */
export function nodeName(n: FlowNode, place: string | undefined): string {
  const end = n.ending === undefined ? [] : [n.ending.name === undefined ? FLOW_SAY.ending : `${kindWord(n.ending.kind)}: ${n.ending.name}`];
  const words = n.lit ? [actWord(n.act), place, n.title, ...end] : [actWord(n.act), FLOW_SAY.unseen, ...end];
  return words.filter((w) => w !== undefined && w !== "").join(", ");
}
