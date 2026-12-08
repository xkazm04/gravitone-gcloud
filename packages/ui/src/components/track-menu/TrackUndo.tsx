"use client";

// THE DELETE'S RECEIPT WITH ITS UNDO (spark audio-compose-unify WP3b): the kit's Toast, its one act the restore,
// read from ./undo.ts so it outlives a list that re-mounts. Always mounted, as the shell's region is: the live
// region exists before the news.
import { useSyncExternalStore } from "react";

import { Toast } from "../toast/Toast.tsx";
import { noUndo, pressUndo, subscribeUndo, undoNote } from "./undo.ts";

export function TrackUndo() {
  const note = useSyncExternalStore(subscribeUndo, undoNote, noUndo);
  return <Toast live message={note.message} open={note.open} seq={note.seq} act={note.undo === undefined ? undefined : { label: "Undo", pending: note.pending, onPress: () => void pressUndo() }} />;
}
