"use client";

// AN AGENT TURN'S PIECES, BY KIND (spark canvas-agent; the /audio studio's view registry, registry schema-driven-ui).
// One entry per piece kind of the wire (../../../_agent/kinds.ts PIECE_KINDS): the `satisfies` makes a new kind a
// type error here until it has a view. A piece that throws draws its own one-line failure in its own slot and the
// rest of the turn lives. Every place a piece names resolves against the live scene; one that names nothing here is
// drawn absent (struck, faint, its key in its accessible name), never dropped silently and never a crash.

import { Component, type ReactNode } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";

import { applyView } from "../../../_agent/apply.ts";
import type { AgentTurn, Piece, PieceKind, PlaceRef } from "../../../_agent/kinds.ts";
import { resolvePlace } from "../../../_agent/place.ts";
import { scopeName } from "../../scene/scopes.ts";
import type { CanvasStore } from "../../store.ts";
import { cx } from "../kit.tsx";
import { ProposalCard } from "./ProposalCard.tsx";
import type { Thread } from "./useThread.ts";
import c from "./chat.module.css";

export type PieceCtx = { readonly st: CanvasStore; readonly thread: Thread; readonly turn: AgentTurn };
type Of<K extends PieceKind> = Extract<Piece, { kind: K }>;
type Entry<K extends PieceKind> = {
  readonly View: (p: { readonly piece: Of<K>; readonly ctx: PieceCtx }) => ReactNode;
  /** Its failure, in words, when its view throws. */
  readonly broken: string;
};

/* ---------- places ---------- */

/** One place as a chip: pressed, the map flies there and opens its sheet. */
export function PlaceChip({ st, place }: { readonly st: CanvasStore; readonly place: PlaceRef }) {
  const s = resolvePlace(st.scene, place);
  if (s === null) {
    return (
      <span className={c.absent}>
        <Chip label={place.id} ghost casing="lower" name={`absent from this map: ${place.type} ${place.id}`} />
      </span>
    );
  }
  return <Chip label={scopeName(s)} casing="lower" onPress={() => applyView(st, { op: "locate", place, sheet: true })} name={`${place.type} ${scopeName(s)}`} />;
}

function Text({ piece }: { readonly piece: Of<"text"> }) {
  return <p className={c.prose}>{piece.text}</p>;
}

function Places({ piece, ctx }: { readonly piece: Of<"places">; readonly ctx: PieceCtx }) {
  return (
    <div className={c.chips} role="group" aria-label="places">
      {piece.places.map((p) => (
        <PlaceChip key={`${p.type}:${p.id}`} st={ctx.st} place={p} />
      ))}
    </div>
  );
}

/* ---------- media: the lots' pictures, a click opens the gallery on the lot ---------- */

function Media({ piece, ctx }: { readonly piece: Of<"media">; readonly ctx: PieceCtx }) {
  const { st } = ctx;
  return (
    <div className={c.strip} role="group" aria-label="pictures">
      {piece.nodes.map((id) => {
        const it = st.scene.itemBy.get(id);
        if (it === undefined) return <PlaceChip key={id} st={st} place={{ type: "item", id }} />;
        const files = st.view.media[id]?.files ?? [];
        const open = (): void => st.openSurface({ kind: "gallery", scope: { type: "item", ref: it }, block: null, focus: it });
        const first = files[0];
        return (
          <button key={id} type="button" className={cx(c.frame, first === undefined && c.bare)} aria-label={`${it.label}, ${files.length} files`} onClick={open}>
            {first === undefined ? (
              <span className={c.frameLabel}>{it.short ?? it.label}</span>
            ) : first.type === "video" ? (
              <video src={first.src} muted playsInline preload="metadata" aria-hidden="true" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={first.src} alt="" loading="lazy" />
            )}
            {files.length > 1 && <b className={c.more}>{files.length}</b>}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- tally: the server's numbers from a named metric ---------- */

function TallyTable({ piece, ctx }: { readonly piece: Of<"tally">; readonly ctx: PieceCtx }) {
  const rows = piece.rows ?? [];
  const keys = [...new Set(rows.flatMap((r) => r.cells.map((x) => x.key)))];
  const scope = piece.scope === undefined ? null : resolvePlace(ctx.st.scene, piece.scope);
  return (
    <table className={c.tally}>
      <caption>
        {piece.metric}
        {piece.scope !== undefined && <> · {scope === null ? piece.scope.id : scopeName(scope)}</>}
      </caption>
      <thead>
        <tr>
          <th scope="col" />
          {keys.map((k) => (
            <th key={k} scope="col">
              {k}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <th scope="row">{r.label}</th>
            {keys.map((k) => {
              const n = r.cells.find((x) => x.key === k)?.n;
              return (
                <td key={k} className={cx(n === 0 && c.zero)}>
                  {n ?? "—"}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ProposalPiece({ piece, ctx }: { readonly piece: Of<"proposal">; readonly ctx: PieceCtx }) {
  return <ProposalCard st={ctx.st} thread={ctx.thread} p={piece.proposal} />;
}

export const PIECE_VIEWS = {
  text: { View: Text, broken: "the words could not be drawn" },
  places: { View: Places, broken: "the places could not be drawn" },
  media: { View: Media, broken: "the pictures could not be drawn" },
  tally: { View: TallyTable, broken: "the numbers could not be drawn" },
  proposal: { View: ProposalPiece, broken: "the proposal could not be drawn" },
} as const satisfies { readonly [K in PieceKind]: Entry<K> };

const REG: { readonly [K in PieceKind]: Entry<K> } = PIECE_VIEWS;

/** One piece's containment: its failure stays in its slot. */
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

function one<K extends PieceKind>(piece: Of<K>, ctx: PieceCtx, i: number): ReactNode {
  const entry: Entry<K> = REG[piece.kind as K];
  const View = entry.View;
  return (
    <Contained key={`${ctx.turn.id}/${i}`} broken={entry.broken}>
      <View piece={piece} ctx={ctx} />
    </Contained>
  );
}

export function Pieces({ ctx }: { readonly ctx: PieceCtx }) {
  return <>{ctx.turn.pieces.map((p, i) => one(p as Of<typeof p.kind>, ctx, i))}</>;
}
