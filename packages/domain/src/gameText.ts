// A LINE'S WORDS AS A SHORT KEY (spark game-engine E1-1). Two readers: a take is stale when its line's hash has moved
// (lib/games/takes.ts), and a line counts as read only while its words are the ones the player read (./gameSave.ts).
// 53 bits, synchronous, the same in Node and in a browser. It tells an edit from no edit; it is not a content address.

function hash53(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, "0");
}

/** The key of a line's words and direction, as they are sent to the voice. */
export function lineHash(l: { readonly text: string; readonly direction?: string | undefined }): string {
  return hash53(JSON.stringify([l.text.trim(), (l.direction ?? "").trim()]));
}

/** What a player has read: this line on this screen, with these words. A rewritten line counts as unread. */
export function seenKey(screenId: string, l: { readonly id: string; readonly text: string }): string {
  return `${screenId}/${l.id}#${hash53(l.text.trim())}`;
}
