// THE UNDO RECEIPT OF A TRACK'S DELETE (spark audio-compose-unify WP3b): one at a time, up for UNDO_MS, its act the
// restore of what was archived. A store outside React, like the shell's receipt queue (app/(studio)/_shell/toast.ts),
// because the list that archived can re-mount under it - the scout canvas re-keys on its songs, so a Delete there
// replaces the very component that would have held this state - and the Undo must outlive that.

/** How long Undo is offered (the owner's ~8 s). */
export const UNDO_MS = 8000;

export type UndoNote = {
  readonly message: string;
  readonly open: boolean;
  readonly seq: number;
  /** Present while the restore can still be asked for. */
  readonly undo?: () => Promise<string | null>;
  readonly pending: boolean;
};

const CLOSED: UndoNote = { message: "", open: false, seq: 0, pending: false };
let current: UndoNote = CLOSED;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function set(next: UndoNote): void {
  current = next;
  for (const l of listeners) l();
}

function closeLater(ms: number): void {
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    set({ message: current.message, open: false, seq: current.seq, pending: false });
  }, ms);
}

/** Say `message`; with `undo`, offer it for UNDO_MS. A newer note replaces an older one and its offer. */
export function showUndo(message: string, undo?: () => Promise<string | null>): void {
  set({ message, open: true, seq: current.seq + 1, pending: false, ...(undo === undefined ? {} : { undo }) });
  closeLater(UNDO_MS);
}

/** Press Undo: the restore runs once; its refusal replaces the note, verbatim, without a second offer. */
export async function pressUndo(): Promise<void> {
  const at = current;
  if (!at.open || at.undo === undefined || at.pending) return;
  if (timer !== null) clearTimeout(timer);
  set({ ...at, pending: true });
  const refused = await at.undo();
  if (current.seq !== at.seq) return;
  if (refused === null) set({ message: at.message, open: false, seq: at.seq, pending: false });
  else showUndo(refused);
}

export const undoNote = (): UndoNote => current;
export const noUndo = (): UndoNote => CLOSED;

export function subscribeUndo(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
