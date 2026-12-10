// THE ONE LEVEL-MATCH MATH. Pure (no node imports), so the hunt's audition in the browser and the
// master comparison page's generator share it: a louder version must not win a listen by volume.

/** The volume that brings `lufs` down to `floor` (the row's quietest measured version); 1 when either is unmeasured. */
export const matchedVolume = (lufs: number | null, floor: number | null): number => (lufs === null || floor === null ? 1 : Math.min(1, 10 ** ((floor - lufs) / 20)));

/** The quietest MEASURED loudness of a row, or null when none was measured. An unmeasured take is never the reference. */
export function quietest(row: readonly (number | null)[]): number | null {
  const m = row.filter((v): v is number => v !== null && Number.isFinite(v));
  return m.length === 0 ? null : Math.min(...m);
}

/** The volume a row's take plays at: matched to the row's quietest measured take, 1 for an unmeasured one. */
export const rowVolume = (lufs: number | null, row: readonly (number | null)[]): number => matchedVolume(lufs !== null && Number.isFinite(lufs) ? lufs : null, quietest(row));
