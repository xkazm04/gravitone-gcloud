// AN AGENT TURN APPLIED IN THE BROWSER (spark canvas-agent). A view op moves the camera or a panel through the very
// function the screen's own control calls (the camera, the store's surfaces, the street's acts, the W key's
// stepBlock); it writes nothing. A proposal runs the screen's OWN act when the person presses Accept, so the
// optimism, the rollback and the toast are the button's. Every place a turn names resolves against the live scene
// first (./place.ts); one that names nothing here is skipped and said, never guessed at.

import { brief, commit, decide, note, pause, run, schedule, slotAct, split, setGoal, undo, unnote, uncommitted, verdict } from "../_canvas/acts.ts";
import { writeVerdict } from "../_canvas/production/ClipOverlay.tsx";
import { acceptSwap, openNode, openStreet, previewCore, setTray, streetOf } from "../_canvas/production/acts.ts";
import { openPipe } from "../_canvas/lanes/acts.ts";
import { goLevel, home, locate, zoomBy } from "../_canvas/render/camera.ts";
import type { Item, Scope } from "../_canvas/scene/types.ts";
import type { CanvasStore } from "../_canvas/store.ts";
import { stepBlock } from "../_canvas/ui/blocker.ts";
import { openFind } from "../_canvas/ui/Search.tsx";
import { resolvePlace } from "./place.ts";
import type { Answer, PlaceRef, Proposal, ViewOp } from "./kinds.ts";

const scopeOf = (st: CanvasStore, ref: PlaceRef | undefined): Scope | null => (ref === undefined ? { type: "all" } : resolvePlace(st.scene, ref));

/** The production's street, opened when it is not the one showing. False when the side holds no such production. */
function onStreet(st: CanvasStore, production: string): boolean {
  if (!st.prod.productions.some((p) => p.id === production)) return false;
  if (streetOf(st)?.id !== production) openStreet(st, production);
  return true;
}

/** Apply one view op. Answers false when it names something this scene does not hold (the op is skipped). */
export function applyView(st: CanvasStore, op: ViewOp): boolean {
  switch (op.op) {
    case "locate": {
      const s = resolvePlace(st.scene, op.place);
      if (s === null || s.type === "all") return false;
      locate(st, s);
      if (op.sheet === true) st.openSheet(s);
      return true;
    }
    case "level":
      goLevel(st, op.level);
      return true;
    case "home":
      home(st);
      return true;
    case "zoom":
      if (!Number.isFinite(op.by)) return false;
      zoomBy(st, Math.min(4, Math.max(0.25, op.by)));
      return true;
    case "lens": {
      const want = op.lens ?? null;
      if (st.ui.lens !== want) st.setLens(want);
      return true;
    }
    case "find":
      openFind(st, op.q);
      return true;
    case "surface":
      return openSurfaceOp(st, op);
    case "close":
      if (op.what !== "sheet") st.closeSurface();
      if (op.what !== "surface") st.closeSheet();
      return true;
    case "blocker":
      stepBlock(st, op.dir);
      return true;
    case "node": {
      if (!onStreet(st, op.production)) return false;
      const p = streetOf(st);
      if (op.node !== undefined && p?.nodes.some((n) => n.id === op.node) !== true) return false;
      openNode(st, op.node ?? null);
      return true;
    }
    case "tray":
      if (st.ui.surface?.kind !== "street") return false;
      setTray(st, op.open);
      return true;
    case "swap-preview":
      if (!st.prod.cores.some((c) => c.id === op.core) || !onStreet(st, op.production)) return false;
      void previewCore(st, op.core);
      return true;
  }
}

function openSurfaceOp(st: CanvasStore, op: Extract<ViewOp, { op: "surface" }>): boolean {
  switch (op.surface) {
    case "gallery": {
      const scope = scopeOf(st, op.place);
      if (scope === null) return false;
      st.openSurface({ kind: "gallery", scope, block: op.block ?? null, focus: scope.type === "item" ? scope.ref : null });
      return true;
    }
    case "audio": {
      const scope = scopeOf(st, op.place);
      if (scope === null) return false;
      st.openSurface({ kind: "audio", scope });
      return true;
    }
    case "brief":
      st.openSurface({ kind: "brief" });
      return true;
    case "street":
      return op.production !== undefined && onStreet(st, op.production);
    case "timeline": {
      const it = op.place?.type === "item" ? st.scene.itemBy.get(op.place.id) : undefined;
      if (it === undefined) return false;
      openPipe(st, it);
      return true;
    }
  }
}

/** Apply a turn's view ops in order; answers the ops it skipped. */
export function applyViews(st: CanvasStore, ops: readonly ViewOp[]): ViewOp[] {
  return ops.filter((op) => !applyView(st, op));
}

/* ---------- proposals: the screen's own act, on the person's press ---------- */

export type Outcome = Pick<Answer, "outcome" | "error">;

/** Resolves when no port call of the store's is in flight (an act's `ask` holds `busy` until it settles). */
function idle(st: CanvasStore): Promise<void> {
  return new Promise((done) => {
    if (st.ui.busy === 0) return done();
    const off = st.subscribe(() => {
      if (st.ui.busy !== 0) return;
      off();
      done();
    });
  });
}

const items = (st: CanvasStore, ids: readonly string[]): Item[] | string => {
  const out: Item[] = [];
  for (const id of ids) {
    const it = st.scene.itemBy.get(id);
    if (it === undefined) return `no lot ${id} on this map`;
    out.push(it);
  }
  return out;
};

/**
 * Runs the act and settles on its answer: a refusal the act showed (st.refuse) is the proposal's error, and an act
 * that answered it did nothing (`none` names why) is not an accept.
 */
async function settled<T>(st: CanvasStore, act: () => Promise<T> | T, none?: (got: T) => string | null): Promise<Outcome> {
  const was = st.ui.toast;
  const got = await act();
  await idle(st);
  const t = st.ui.toast;
  if (t !== was && t !== null && st.ui.error === t.text) return { outcome: "failed", error: t.text };
  const why = none?.(got) ?? null;
  return why === null ? { outcome: "accepted" } : { outcome: "failed", error: why };
}

const failed = (error: string): Outcome => ({ outcome: "failed", error });

/** Run a proposal through the screen's own act. Never throws: an act's refusal comes back as `failed`. */
export async function acceptProposal(st: CanvasStore, p: Proposal): Promise<Outcome> {
  try {
    return await accept(st, p);
  } catch (e) {
    return failed(e instanceof Error ? e.message : String(e));
  }
}

async function accept(st: CanvasStore, p: Proposal): Promise<Outcome> {
  switch (p.verb) {
    case "verdicts": {
      const its = items(st, p.input.changes.map((c) => c.node));
      if (typeof its === "string") return failed(its);
      // acts.verdict takes keep or reject: a cleared verdict (null) has no press on this screen.
      const clear = p.input.changes.find((c) => c.verdict === null);
      if (clear !== undefined) return failed(`a cleared verdict on ${clear.node} has no act on the canvas`);
      return settled(st, () => {
        p.input.changes.forEach((c, i) => {
          const it = its[i];
          if (it !== undefined && c.verdict !== null) verdict(st, it, c.verdict, { reasons: c.reasons, ...(c.note === undefined ? {} : { note: c.note }) });
        });
      });
    }
    case "undo": {
      // acts.undo takes back the last uncommitted verdict, whatever its packet: it runs only when that is this packet.
      const last = uncommitted(st).at(-1);
      if (last === undefined || last.packet !== p.input.packet) return failed(`the last uncommitted verdict is not in ${p.input.packet}`);
      return settled(st, () => undo(st));
    }
    case "commit": {
      // acts.commit commits every packet an uncommitted verdict touched; it runs only when those are the proposal's.
      const open = new Set(uncommitted(st).map((e) => e.packet).filter((x): x is string => x !== null));
      const want = new Set(p.input.packets);
      if (open.size === 0 || [...open].some((x) => !want.has(x))) return failed(`the uncommitted verdicts are in ${[...open].join(", ") || "no packet"}`);
      return settled(st, () => commit(st), (done) => (done.length === 0 ? "nothing was committed" : null));
    }
    case "note":
      return settled(st, () => note(st, { kind: p.input.kind, key: p.input.key, name: p.input.name }, p.input.text, p.input.stance), (ok) => (ok ? null : "a note says something: words, a stance, or both"));
    case "unnote":
      return settled(st, () => unnote(st, p.input.id));
    case "goal":
      return settled(st, () => setGoal(st, p.input));
    case "pause": {
      const r = st.scene.rivers.find((x) => x.group === p.input.ref);
      if (r === undefined || r.synthetic) return failed(`no river ${p.input.ref} on this map`);
      // acts.pause flips the river: it runs only when the river is not already where the proposal puts it.
      if (r.paused === p.input.paused) return { outcome: "accepted" };
      return settled(st, () => pause(st, r));
    }
    case "split":
      return settled(st, () => split(st, p.input.audience));
    case "audio":
      return acceptAudio(st, p.input);
    case "swapAccept": {
      if (!onStreet(st, p.input.production)) return failed(`no production ${p.input.production}`);
      await previewCore(st, p.input.core);
      if (st.ui.street.preview === null) return failed(st.ui.street.error ?? `no preview of ${p.input.core}`);
      await acceptSwap(st);
      return st.ui.street.error === null ? { outcome: "accepted" } : failed(st.ui.street.error);
    }
    case "productionVerdict": {
      const { production, ...v } = p.input;
      const error = await writeVerdict(st, production, v);
      return error === null ? { outcome: "accepted" } : failed(error);
    }
  }
}

async function acceptAudio(st: CanvasStore, input: Extract<Proposal, { verb: "audio" }>["input"]): Promise<Outcome> {
  switch (input.verb) {
    case "brief":
    case "run":
    case "schedule": {
      const its = items(st, input.nodes);
      if (typeof its === "string") return failed(its);
      if (input.verb === "brief") return settled(st, () => brief(st, its));
      // The acts read the cadence the desk holds: the proposal's is set there first, as the desk's own picker does.
      st.set("cadence", input.cadence);
      const why = (n: number): string | null => (n > 0 ? null : `0 of ${its.length} ${input.verb === "run" ? "ready to run" : "laid and ready to slot"}`);
      return settled(st, () => (input.verb === "run" ? run(st, its, input.toCalendar) : schedule(st, its)), why);
    }
    case "decide": {
      const it = st.scene.itemBy.get(input.node);
      if (it === undefined) return failed(`no lot ${input.node} on this map`);
      return settled(st, () => decide(st, it, input.decision));
    }
    case "move":
    case "cancel":
    case "publish": {
      const slot = st.ui.slots.find((x) => x.id === input.slot);
      if (slot === undefined) return failed(`no slot ${input.slot} on the calendar`);
      return settled(st, () => slotAct(st, input.verb, slot, input.verb === "move" ? input.by : 0));
    }
  }
}
