// THE DOOR A SAVE COMES IN BY, asked for when one is read and not before: its validator is the heaviest thing the player
// uses (about 450 KB before compression, measured 2026-12-08), and the title page can be drawn while it arrives.

export type SaveDoor = typeof import("@gt/domain/gameSave.schema");

export const saveDoor = (): Promise<SaveDoor> => import("@gt/domain/gameSave.schema");
