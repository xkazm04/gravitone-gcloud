// TIME THAT STOPS WITH THE STORY (spark game-engine WP-B2): every wait of a play - the reveal, the reading time, a timed
// choice, the skip's beat - runs only while the story does. Under a menu, a question or a hidden tab it holds what is left
// and goes on from there.

type Wait = { left: number; readonly fn: () => void; since: number; id?: ReturnType<typeof setTimeout> };

export class Waits {
  private readonly now: () => number;
  private readonly held = new Map<string, Wait>();
  private on = false;

  constructor(now: () => number) {
    this.now = now;
  }

  /** `fn` after `ms` of running time; a wait of the same name is replaced. */
  after(name: string, ms: number, fn: () => void): void {
    this.drop(name);
    const w: Wait = { left: ms, fn, since: 0 };
    this.held.set(name, w);
    if (this.on) this.arm(name, w);
  }

  has(name: string): boolean {
    return this.held.has(name);
  }

  drop(name: string): void {
    const w = this.held.get(name);
    if (w?.id !== undefined) clearTimeout(w.id);
    this.held.delete(name);
  }

  clear(): void {
    for (const name of [...this.held.keys()]) this.drop(name);
  }

  run(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    for (const [name, w] of this.held) {
      if (on) {
        this.arm(name, w);
        continue;
      }
      if (w.id !== undefined) clearTimeout(w.id);
      delete w.id;
      w.left = Math.max(0, w.left - (this.now() - w.since));
    }
  }

  private arm(name: string, w: Wait): void {
    w.since = this.now();
    w.id = setTimeout(() => {
      this.held.delete(name);
      w.fn();
    }, w.left);
  }
}

/** Characters read a second at `autoSpeed` 1, and the moment it takes to look down at a line. */
const READ = { cps: 15, look: 900 } as const;

/** How long a line stays up for its reader. */
export const readingMs = (text: string, autoSpeed: number): number => (READ.look + (text.length / READ.cps) * 1000) / autoSpeed;
