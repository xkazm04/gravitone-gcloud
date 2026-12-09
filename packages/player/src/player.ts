import { hereOf } from "@gt/domain/gamePlay";
import { reconcile } from "@gt/domain/gameReconcile";
import { startPlay, type Play } from "@gt/domain/gameRun";
import { mergeProfiles, type GameSave, type Prefs } from "@gt/domain/gameSave";
import type { ShellPage } from "@gt/domain/gameShell";

import { screenOf, standing, type PlayerGame, type PlayerScreen } from "./game.ts";
import { FILE_ITEM } from "./shell/pages.ts";
import { withPref } from "./shell/prefs.ts";
import { reducedMotion, type How } from "./stage/cues.ts";
import { Keeper } from "./state/keeper.ts";
import { backTo, sceneAlone, seenAt } from "./state/moves.ts";
import { fileText, kindOf, newestOf, nextSlot, readFile, saveOf, withSave } from "./state/slots.ts";
import type { Sound } from "./state/state.ts";
import type { SaveStore } from "./state/store.ts";
import { Story, type Landing, type StoryOptions } from "./story.ts";
import { ASKS, changeWords, MENU, whenWord, type MenuId, type Question } from "./words.ts";

// THE PLAYER (spark game-engine WP-B2): the story being told (./story.ts) and everything around it - which page is open over
// which, the saves, what was seen, the preferences - as one object with no page in it. React draws its snapshot
// (./components/GamePlayer.tsx); a test drives it with a clock and a store of its own.
//
// KEEPING. Every line is kept in an autosave, so a reload comes back to it, and every choice starts the next of the five.
// A store that refuses is told in its own words and the story goes on (./state/keeper.ts). Autosaves are written over as
// the story goes on, so what is in no save of the player's own is asked about before a new game or a load leaves it.

/** (spark dating-sim) A live run's scenes, as the player plays them beside the written screens. */
export type PlayerRun = { readonly id: string; readonly screens: readonly PlayerScreen[] };

/** `runs`: a live run read back, for a save that stands on its scenes (absent = a save's live scenes are cut, as gone). */
export type PlayerOptions = StoryOptions & { readonly store: SaveStore; readonly runs?: (runId: string) => Promise<PlayerRun | undefined> };

/** The game with a run's scenes beside its written screens; a scene whose id the game already holds is left out. */
const withRunScreens = (g: PlayerGame, run: PlayerRun | undefined): PlayerGame => (run === undefined ? g : { ...g, screens: [...g.screens, ...run.screens.filter((x) => !g.screens.some((s) => s.id === x.id))] });

export class Player extends Story {
  private readonly store: SaveStore;
  private readonly keeper: Keeper;
  private reading: Promise<void> | undefined;
  /** The story while a scene is played again. */
  private aside: Play | undefined;
  /** The autosave this stretch of the story is kept in. */
  private slot: string | undefined;
  /** The story has moved since the player last saved or loaded it themselves. */
  private loose = false;
  private onYes: (() => void) | undefined;
  /** The item last in hand on each open page, so back returns to it. */
  private readonly hands = new Map<ShellPage, string>();
  /** The game as it is written, and the live run played beside it (its scenes are in `s.game`). */
  private base: PlayerGame;
  private run: PlayerRun | undefined;
  private readonly runs: PlayerOptions["runs"];

  constructor(o: PlayerOptions) {
    super(o);
    this.store = o.store;
    this.base = o.game;
    this.runs = o.runs;
    this.keeper = new Keeper(
      o.store,
      (kept) => this.set({ saves: withSave(this.s.saves, kept) }),
      (message) => this.set({ trouble: message }),
    );
  }

  /* ── its life ─────────────────────────────────────────────────────────── */

  /** From being mounted until `stop`. */
  async start(sound?: Sound): Promise<void> {
    this.live = true;
    this.sound = sound;
    this.reading ??= this.read();
    await this.reading;
    if (!this.live) return;
    this.sound?.setPrefs(this.s.prefs);
    this.tune();
    this.pace();
  }
  stop(): void {
    this.live = false;
    this.sound = undefined;
    this.pace();
  }
  private async read(): Promise<void> {
    const r = await this.store.read(this.s.game.slug);
    if (r.ok) this.seen = new Set(r.value.profile.lines);
    const trouble = r.ok ? r.value.refused[0]?.message : r.error.message;
    this.set({
      ready: true,
      ...(r.ok ? { saves: r.value.saves, profile: r.value.profile, prefs: r.value.prefs, still: reducedMotion(r.value.prefs, this.system), unread: r.value.refused.flatMap((x) => (x.slot === undefined ? [] : [x.slot])) } : {}),
      ...(trouble === undefined ? {} : { trouble }),
    });
    if (this.s.play !== undefined) this.enter(this.s.play);
  }
  /** Everything asked to be kept is kept, or refused. */
  settled(): Promise<void> {
    return this.keeper.idle();
  }

  /** The story was edited while it is played: the play is read against it as a save would be. */
  setGame(written: PlayerGame): void {
    if (written === this.base) return;
    this.base = written;
    const game = withRunScreens(written, this.run);
    const p = this.s.play;
    const save = p === undefined || game.updatedAt === this.s.game.updatedAt ? undefined : saveOf(this.s.game, p, "auto-1", this.stamp(), 0);
    this.set({ game });
    if (save === undefined) return;
    const next = reconcile(save, game);
    if (next.changes.length === 0) this.set({ play: next.play });
    else this.go(next.play, "load", { arrive: true, keep: false });
  }
  /** (spark dating-sim) The live run played now: its scenes join the game, the walk stays, saves name it. */
  setRun(run: PlayerRun | undefined): void {
    this.run = run;
    this.set({ game: withRunScreens(this.base, run) });
  }
  get runId(): string | undefined {
    return this.run?.id;
  }
  /** Where a way on lands (the live world's write-ahead); undefined = where the engine takes it. */
  setLanding(landing: Landing | undefined): void {
    this.landing = landing;
  }
  private stamp(): string {
    return new Date(this.now()).toISOString();
  }

  /* ── keeping ──────────────────────────────────────────────────────────── */

  protected keep(p: Play, how: How, arrived: boolean): void {
    this.see(p);
    this.loose = true;
    const via = hereOf(p.walk)?.via;
    const chose = arrived && (how === "play" || how === "skip") && via !== undefined && "choice" in via;
    const held = this.keeper.waiting.reduce(withSave, this.s.saves);
    if (this.slot === undefined || chose) this.slot = nextSlot(held, "auto", this.s.unread);
    const save = this.slot === undefined ? undefined : saveOf(this.s.game, p, this.slot, this.stamp(), this.playMs, this.run?.id);
    if (save !== undefined) this.keeper.save(save);
  }
  private see(p: Play): void {
    const now = seenAt(this.s.game, p);
    const profile = mergeProfiles(this.s.profile, { ...this.s.profile, ...now });
    const had = this.s.profile;
    for (const l of now.lines) this.seen.add(l);
    if ((["lines", "screens", "choices", "endings"] as const).every((k) => profile[k].length === had[k].length)) return;
    this.set({ profile });
    this.keeper.profile(profile);
  }
  /** Stand in the story as a thing of its own: seen, and in no autosave until it moves. */
  private enter(p: Play, how: How = "play"): void {
    this.go(p, how, { arrive: true, keep: false, stack: ["play"] });
    this.see(p);
    this.loose = false;
  }

  /** The story into a slot of the player's own, said when it is kept. */
  private async write(slot: string): Promise<void> {
    const p = this.s.play;
    const save = p === undefined || this.s.replay ? undefined : saveOf(this.s.game, p, slot, this.stamp(), this.playMs, this.run?.id);
    if (save === undefined) return;
    const r = await this.store.putSaves([save]);
    if (!r.ok) return this.set({ trouble: r.error.message });
    if (this.s.play === p) this.loose = false;
    this.set({ saves: withSave(this.s.saves, save), unread: this.s.unread.filter((x) => x !== slot), kept: this.s.kept + 1 }, "trouble");
  }
  quickSave(): Promise<void> {
    const slot = nextSlot(this.s.saves, "quick", this.s.unread);
    return slot === undefined ? Promise.resolve() : this.write(slot);
  }
  private saveTo(slot: string): void {
    const held = this.s.saves.find((x) => x.slot === slot);
    const go = (): void => void this.write(slot);
    if (held !== undefined) this.question(ASKS.overwrite(slot, this.titleOf(held.screenId) ?? held.screenId, whenWord(held.at)), go);
    else if (this.s.unread.includes(slot)) this.question(ASKS.unreadable(slot), go);
    else go();
  }
  /** A save on a live run's scenes is read against the game with that run beside it, read back first. */
  private bring(save: GameSave): void {
    if (save.run === this.run?.id) return this.bringNow(save);
    if (save.run === undefined || this.runs === undefined) {
      this.setRun(undefined);
      return this.bringNow(save);
    }
    void this.runs(save.run).then(
      (run) => {
        this.setRun(run);
        this.bringNow(save);
      },
      () => this.bringNow(save),
    );
  }
  private bringNow(save: GameSave): void {
    const { play, changes } = reconcile(save, this.s.game);
    // Going on with the newest autosave goes on in it; an older one is left as it was.
    this.slot = kindOf(save.slot) === "auto" && newestOf(this.s.saves)?.slot === save.slot ? save.slot : undefined;
    this.clock(save.playMs);
    this.hands.clear();
    const told = changeWords(changes, (id) => this.titleOf(id));
    if (told.length > 0) this.set({ told });
    this.enter(play, "load");
  }
  private titleOf(id: string): string | undefined {
    return screenOf(this.s.game, id)?.title;
  }

  /** Every save and what was seen, as the text of a file. */
  fileOut(): string {
    return fileText(this.s.game.slug, { saves: this.s.saves, profile: this.s.profile });
  }
  /** A file the player chose: all of it or none, asked about when it replaces saves. */
  async fileIn(text: string): Promise<void> {
    const r = await readFile(this.s.game.slug, text);
    if (!r.ok) return this.set({ trouble: r.error.message });
    const over = r.value.saves.filter((s) => this.s.unread.includes(s.slot) || this.s.saves.some((x) => x.slot === s.slot)).length;
    const go = (): void => void this.takeFile(r.value.saves, mergeProfiles(this.s.profile, r.value.profile));
    if (over === 0) go();
    else this.question(ASKS.bring(over), go);
  }
  private async takeFile(saves: readonly GameSave[], profile: PlayerProfile): Promise<void> {
    const r = await this.store.putSaves(saves, profile);
    if (!r.ok) return this.set({ trouble: r.error.message });
    for (const l of profile.lines) this.seen.add(l);
    const came = new Set(saves.map((s) => s.slot));
    this.slot = undefined;
    this.set({ saves: saves.reduce(withSave, this.s.saves), profile, unread: this.s.unread.filter((x) => !came.has(x)) }, "trouble");
  }

  /* ── questions ────────────────────────────────────────────────────────── */

  private question(ask: Question, yes: () => void): void {
    this.onYes = yes;
    this.set({ ask });
  }
  answer(yes: boolean): void {
    const go = this.onYes;
    this.onYes = undefined;
    this.set({}, "ask");
    if (yes) go?.();
  }
  /** What became of the save was read. */
  heard(): void {
    this.set({}, "told");
    this.follow();
  }
  dismiss(): void {
    this.set({}, "trouble");
  }
  fail(message: string): void {
    this.set({ trouble: message });
  }
  private leaving(yes: string, go: () => void): void {
    const at = this.loose ? standing(this.s.game, this.s.play)?.screen : undefined;
    if (at === undefined) go();
    else this.question(ASKS.leave(at.title, yes), go);
  }

  /* ── pages ────────────────────────────────────────────────────────────── */

  handOf(page: ShellPage): string | undefined {
    return this.hands.get(page);
  }
  hold(page: ShellPage, id: string): void {
    this.hands.set(page, id);
  }
  open(page: ShellPage): void {
    this.hands.delete(page);
    if (this.page === "play") this.hush();
    this.waits.drop("skip");
    this.set({ stack: [...this.s.stack, page], skipping: false, bare: false, full: true });
  }
  /** Back a page; from the story, into the pause. Answers whether there was anywhere to go. */
  close(): boolean {
    if (this.s.ask !== undefined) this.answer(false);
    else if (this.s.told !== undefined) this.heard();
    else if (this.s.bare) this.set({ bare: false });
    else if (this.s.replay && this.page === "play") this.endReplay();
    else if (this.page === "play") this.open("menu");
    else if (this.s.stack.length > 1) {
      this.set({ stack: this.s.stack.slice(0, -1) });
      this.follow();
    } else return false;
    return true;
  }
  /** The item in hand is taken. A save page's file item is the page's own to open (it needs the browser). */
  takeItem(page: ShellPage, id: string): void {
    if (page === "title" || page === "menu") this.pick(id);
    else if (page === "history" && this.s.play !== undefined) this.go(backTo(this.s.game, this.s.play, Number(id), 0), "back", { arrive: true, stack: ["play"] });
    else if (page === "save" && id !== FILE_ITEM) this.saveTo(id);
    else if (page === "gallery" || (page === "endings" && this.s.profile.endings.includes(id))) this.replay(id);
    else if (page === "load") {
      const s = this.s.saves.find((x) => x.slot === id);
      if (s !== undefined) this.leaving(MENU.load, () => this.bring(s));
    }
  }
  private pick(id: string): void {
    if (!isMenu(id)) return;
    if (id === "resume") this.close();
    else if (id === "title") this.toTitle();
    else if (id === "new") this.leaving(MENU.new, () => this.newGame());
    else if (id === "continue") this.goOn();
    else this.open(id);
  }
  toTitle(): void {
    this.hush();
    this.hands.clear();
    this.set({ stack: ["title"], bare: false, skipping: false });
    this.tune();
  }
  private goOn(): void {
    const newest = newestOf(this.s.saves);
    if (this.s.play !== undefined) {
      this.set({ stack: ["play"] });
      this.tune();
      this.follow();
    } else if (newest !== undefined) this.bring(newest);
  }
  /** From the start of the story; also what an ending offers. */
  newGame(): void {
    this.setRun(undefined);
    const p = startPlay(this.s.game);
    if (p === undefined) return;
    this.slot = undefined;
    this.clock(0);
    this.hands.clear();
    this.enter(p);
  }
  /** A new run standing where `p` stands, as the route map starts one (mechanics `flowchart`): asked about like a new game
   *  when the story so far is in no save of the player's own, and kept in an autosave of its own, so the run it leaves keeps
   *  the one it was in. */
  playFrom(p: Play): void {
    this.leaving(MENU.new, () => {
      this.slot = undefined;
      this.clock(0);
      this.hands.clear();
      this.enter(p);
    });
  }
  /** (spark dating-sim) "Back to <beat>" after a refusal: a fresh walk up to that beat (../date/heart.ts `retryPlay`), in an
   *  autosave of its own, played as an arrival so her talk there opens again. */
  retry(p: Play): void {
    this.slot = undefined;
    this.hands.clear();
    this.enter(p);
  }
  /** The owner's hand in a test: any position, as it is given. */
  place(p: Play): void {
    this.enter(p, "load");
  }

  private replay(id: string): void {
    const p = sceneAlone(this.s.game, id);
    if (p === undefined) return;
    this.aside = this.s.play;
    this.set({ replay: true });
    this.go(p, "play", { arrive: true, stack: [...this.s.stack, "play"] });
  }
  protected endReplay(): void {
    this.hush();
    this.waits.clear();
    const p = this.aside;
    this.aside = undefined;
    const stack = this.s.stack.slice(0, -1);
    if (p === undefined) this.set({ replay: false, full: true, stack }, "play", "beat", "timed");
    else {
      this.set({ replay: false });
      this.go(p, "load", { arrive: true, keep: false, stack });
    }
    this.tune();
  }

  /* ── preferences ──────────────────────────────────────────────────────── */

  setPref(id: string, at: number): void {
    const prefs = withPref(this.s.prefs, id, at);
    if (prefs !== this.s.prefs) this.prefer(prefs);
  }
  /** Auto-play on or off, at the pace it had. */
  auto(): void {
    this.prefer({ ...this.s.prefs, auto: !this.s.prefs.auto });
  }
  private prefer(prefs: Prefs): void {
    const timing = prefs.noTimeLimit !== this.s.prefs.noTimeLimit;
    this.set({ prefs });
    this.sound?.setPrefs(prefs);
    this.restage();
    if (timing) this.retime();
    void this.store.putPrefs(prefs).then((r) => (r.ok ? undefined : this.set({ trouble: r.error.message })));
    this.follow();
  }
}

type PlayerProfile = Parameters<typeof mergeProfiles>[0];
const isMenu = (id: string): id is MenuId => Object.hasOwn(MENU, id);
