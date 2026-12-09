// THE LIVE RATE (spark game-mechanics WP-6): one `game-live` turn per 2 s per game, per server. A turn spawns the
// operator's seat, so a held key or a looping client must not queue a dozen of them; the second inside the gap is refused
// before the seat is asked. Per game, not per person: studio play has one owner, and a game is what a turn reads.

export const LIVE_GAP_MS = 2_000;

const last = new Map<string, number>();

/** Whether `slug` may take a live turn at `now`; a yes takes the slot. */
export function liveSlot(slug: string, now: number = Date.now(), gap: number = LIVE_GAP_MS): boolean {
  const at = last.get(slug);
  if (at !== undefined && now - at < gap) return false;
  last.set(slug, now);
  return true;
}

/** Test-only: forget every slot. */
export function __resetLiveRate(): void {
  last.clear();
}
