"use client";

// AN AGENT TURN'S PIECES ON /reels/new, BY KIND (WP-C; the canvas's view registry, ../../../scout/canvas/_canvas/ui/
// chat/pieces.tsx). The `satisfies` makes a new piece kind a type error here until it has a view; a piece that throws
// draws its own one-line failure in its own slot and the rest of the turn lives.

import { Component, type ReactNode } from "react";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { AgentTurn, MoodImage, Piece, PieceKind } from "../_agent/kinds.ts";
import { samePick } from "../_agent/draft.ts";
import type { ReelCtx } from "./ctx.ts";
import { ProposalCard } from "./ProposalCard.tsx";
import c from "./chat.module.css";

type Of<K extends PieceKind> = Extract<Piece, { kind: K }>;
type Entry<K extends PieceKind> = { readonly View: (p: { readonly piece: Of<K>; readonly ctx: ReelCtx }) => ReactNode; readonly broken: string };

function Text({ piece }: { readonly piece: Of<"text"> }) {
  return <p className={c.prose}>{piece.text}</p>;
}

/** One moodboard image: pressed, it becomes the card's pick (the look the person leans to; no moodboard draws from it). */
export function Frame({ ctx, img, size = "sm" }: { readonly ctx: ReelCtx; readonly img: MoodImage; readonly size?: "sm" | "lg" }) {
  const picked = samePick(ctx.draft.pick, img);
  return (
    <button type="button" className={`${c.frame} ${size === "lg" ? c.frameLg : ""}`} aria-pressed={picked} aria-label={`concept ${img.n}, ${img.technique}${picked ? ", picked" : ""}`} onClick={() => ctx.setDraft({ ...ctx.draft, pick: img })}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ctx.srcOf(img)} alt="" loading="lazy" />
      <b className={c.n}>{img.n}</b>
    </button>
  );
}

function Images({ piece, ctx }: { readonly piece: Of<"image">; readonly ctx: ReelCtx }) {
  return (
    <div className={c.images}>
      {piece.images.length > 0 && (
        <div className={c.strip} role="group" aria-label="concept images">
          {piece.images.map((img) => (
            <Frame key={img.sha} ctx={ctx} img={img} />
          ))}
        </div>
      )}
      {(piece.failed ?? []).map((f) => (
        <ErrorLine key={f} message={f} />
      ))}
    </div>
  );
}

function ProposalPiece({ piece, ctx }: { readonly piece: Of<"proposal">; readonly ctx: ReelCtx }) {
  return <ProposalCard ctx={ctx} p={piece.proposal} />;
}

export const PIECE_VIEWS = {
  text: { View: Text, broken: "the words could not be drawn" },
  image: { View: Images, broken: "the images could not be drawn" },
  proposal: { View: ProposalPiece, broken: "the proposal could not be drawn" },
} as const satisfies { readonly [K in PieceKind]: Entry<K> };

const REG: { readonly [K in PieceKind]: Entry<K> } = PIECE_VIEWS;

class Contained extends Component<{ readonly broken: string; readonly children: ReactNode }, { readonly error: string | null }> {
  override state: { readonly error: string | null } = { error: null };
  static getDerivedStateFromError(e: unknown): { error: string } {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  override render(): ReactNode {
    if (this.state.error !== null) return <p className={c.broken} role="status">{`${this.props.broken} (${this.state.error})`}</p>;
    return this.props.children;
  }
}

function one<K extends PieceKind>(piece: Of<K>, ctx: ReelCtx, turn: AgentTurn, i: number): ReactNode {
  const entry: Entry<K> = REG[piece.kind as K];
  const View = entry.View;
  return (
    <Contained key={`${turn.id}/${i}`} broken={entry.broken}>
      <View piece={piece} ctx={ctx} />
    </Contained>
  );
}

export function Pieces({ ctx, turn }: { readonly ctx: ReelCtx; readonly turn: AgentTurn }) {
  return <>{turn.pieces.map((p, i) => one(p as Of<typeof p.kind>, ctx, turn, i))}</>;
}
