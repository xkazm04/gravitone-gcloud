import type { GameSave, Profile } from "@gt/domain/gameSave";

import type { SaveStore } from "./store.ts";

// KEEPING WITHOUT WAITING (spark game-engine WP-B2): the story never stands still for a write. One write is out at a time; what
// comes up meanwhile waits, the newest for each slot only, so a held key cannot queue a hundred. A store that refuses is
// told once in its own words, and again only if it starts to refuse in others.

export class Keeper {
  private readonly store: SaveStore;
  private readonly onKept: (s: GameSave) => void;
  private readonly onTrouble: (message: string) => void;
  private readonly saves = new Map<string, GameSave>();
  private seen: Profile | undefined;
  private out: GameSave | undefined;
  private running: Promise<void> | undefined;
  private told: string | undefined;

  constructor(store: SaveStore, onKept: (s: GameSave) => void, onTrouble: (message: string) => void) {
    this.store = store;
    this.onKept = onKept;
    this.onTrouble = onTrouble;
  }

  /** Saves asked for and not yet kept. */
  get waiting(): readonly GameSave[] {
    return [...(this.out === undefined ? [] : [this.out]), ...this.saves.values()];
  }

  save(s: GameSave): void {
    this.saves.set(s.slot, s);
    this.run();
  }
  profile(p: Profile): void {
    this.seen = p;
    this.run();
  }
  /** Once everything asked for is kept or refused. */
  async idle(): Promise<void> {
    while (this.running !== undefined) await this.running;
  }

  private run(): void {
    this.running ??= this.drain().finally(() => {
      this.running = undefined;
    });
  }
  private async drain(): Promise<void> {
    // After this turn, so a line's save and what it saw go as one write.
    await Promise.resolve();
    for (;;) {
      const next = this.saves.values().next().value;
      const seen = this.seen;
      if (next === undefined && seen === undefined) return;
      this.seen = undefined;
      if (next !== undefined) this.saves.delete(next.slot);
      this.out = next;
      const r = next !== undefined ? await this.store.putSaves([next], seen) : seen !== undefined ? await this.store.mergeProfile(seen) : undefined;
      this.out = undefined;
      if (r === undefined) return;
      if (!r.ok) {
        if (r.error.message !== this.told) this.onTrouble(r.error.message);
        this.told = r.error.message;
        continue;
      }
      this.told = undefined;
      if (next !== undefined) this.onKept(next);
    }
  }
}
