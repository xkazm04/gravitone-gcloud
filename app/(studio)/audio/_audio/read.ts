import "server-only";

// WHAT THE AUDIO LANE'S SERVER READS SHARE. The retired composer's reader (readAudio: terms,
// seed takes, drafts, references) went with the compose UI (commit 93302e24); the desks' readers
// (_hunt, _insight, _lessons, arrangeRead) still wrap each part of a read in the same `Read`, so
// one part failing is a line over that part, not a blank page.

export type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

/** The request's clock for the receipt sheet (read once, outside render). */
export const audioNow = (): number => Date.now();
