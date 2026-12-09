// WHERE A GAME'S MEDIA IS (spark game-engine E1-1). @gt/player runs in the studio and, built alone, as a web page with no
// studio behind it, so it never spells an address: whoever mounts it passes this resolver (the studio answers the blob
// route, a web build its own files). It depends on @gt/domain and React only - no Next, no @gt/ui, no studio route
// (pipeline/next-gates.mts boundaries).

export type MediaKind = "picture" | "portrait" | "voice" | "track" | "ornament";

/** The address of a blob, or undefined when its bytes are not here: the player shows what it can without them. `width` is
 *  how wide a picture is drawn, in pixels, for whoever holds smaller copies; absent = the whole picture. */
export type MediaResolver = (blobSha: string, kind: MediaKind, width?: number) => string | undefined;
