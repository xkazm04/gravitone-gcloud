import "server-only";

// THE OVERVIEW'S READ (spark audio-compose-unify WP1): what is in each room now, for the card's foot. Every room is
// read in parallel through the cheapest export its store already has - a list or a count, never a desk's full
// reader - and every read is held on its own: one that throws or answers an error leaves THAT room with no state
// (its card draws no foot), never a crash of the page and never a stand-in. Arrange, Song lab and Rubric are not
// read here: the page already reads their tallies for the column, and the overview draws those.
//
// Cost (measured on the WP1 dev server, see the WP1 report): compose reads two indexed event queries (the newest
// studio event, then that one conversation by its subject) rather than the studio port's whole fold; release reads
// the record list, not the release port's shelf of kept takes; strengths and lessons share ONE sound-ledger read.
// Batch reads the newest batch from what a batch leaves (lib/sound/batchList.ts: an sfx batch's brief file, a music
// batch's N Suno drafts in suno.json) - one file or one listing, never the kernel's Runs (WP-F2).
import { parseStudioEvent, STUDIO_EVENTS, type StudioEventType } from "@gt/domain/audio.studio.events";
import { queryEvents } from "@gt/kernel/events-query";
import { MIN_N } from "@gt/ui/components/audio/strengths.ts";

import { kernel } from "../../../../lib/kernelStore.ts";
import { listReleases } from "../../../../lib/release/store.ts";
import { newestBatch } from "../../../../lib/sound/batchList.ts";
import { listCovers } from "../../../../lib/sound/cover/store.ts";
import { isVersionOnly } from "../../../../lib/sound/ledger.ts";
import { readHunts, readLedger } from "../../../../lib/sound/store.ts";
import type { Kind } from "../_audio/desk.ts";
import { fixturePort as releaseFixture } from "../_release/_port/fixture.ts";
import { STUDIO_SUBJECT_KIND } from "../studio/_live/say.ts";
import { fixturePort as studioFixture } from "../studio/_port/fixture.ts";
import { foldStudioEvents } from "../studio/_port/ledger.ts";
import type { StudioSource } from "../studio/url.ts";
import { batchState, composeState, coverState, huntState, lessonsState, providersAtFloor, releaseState, strengthsState, type Room, type RoomState, type RoomStates } from "./roomState.ts";

/** The most of one conversation the compose state reads (the kernel's page cap). */
const SESSION_READ = 1000;

type Newest = { readonly title: string; readonly answers: number; readonly at: string } | null;

/** The newest live conversation: its title, its agent answers, the instant of its newest event. */
function newestLive(): Newest {
  const k = kernel();
  if (!k.ok) throw k.error;
  const types = [STUDIO_EVENTS.say, STUDIO_EVENTS.turn];
  const top = queryEvents(k.value.store, { type: types, by: "seq", order: "desc", limit: 1 });
  if (!top.ok) throw top.error;
  const last = top.value.events[0];
  if (last === undefined) return null;
  const r = parseStudioEvent(last.type as StudioEventType, last.data);
  if (!r.ok) throw r.error;
  const all = queryEvents(k.value.store, { type: types, subject: { kind: STUDIO_SUBJECT_KIND, id: r.value.session }, by: "seq", order: "desc", limit: SESSION_READ });
  if (!all.ok) throw all.error;
  const session = foldStudioEvents(all.value.events.map((e) => ({ seq: e.seq, at: e.at, type: e.type, data: e.data }))).sessions[0];
  if (session === undefined) return null;
  return { title: session.title, answers: session.turns.filter((t) => t.turn.from === "agent").length, at: last.at };
}

/** The first scripted conversation, as the studio's `&source=fixture` opens it. */
async function newestFixture(): Promise<Newest> {
  const session = (await studioFixture.read()).sessions[0];
  if (session === undefined) return null;
  const at = session.turns.at(-1)?.turn.at ?? "";
  return { title: session.title, answers: session.turns.filter((t) => t.turn.from === "agent").length, at };
}

async function releases(source: StudioSource): Promise<RoomState> {
  if (source === "fixture") return releaseState((await releaseFixture.read()).records[0]?.release ?? null);
  const r = await listReleases();
  if (!r.ok) throw r.error;
  return releaseState(r.value[0]?.release ?? null);
}

/** One room's read, held on its own: an error is logged with the room's name and the room has no state. */
async function held(room: Room, read: () => RoomState | Promise<RoomState>): Promise<readonly [Room, RoomState | null]> {
  try {
    return [room, await read()];
  } catch (e) {
    console.error(`audio overview: the ${room} state did not read: ${e instanceof Error ? e.message : String(e)}`);
    return [room, null];
  }
}

/** Every room's state the overview reads itself. `source` is the studio's own side (`&source=fixture`), the one
 *  the Compose and Releases cards open on, so a card never says what its room will not show. */
export async function readRoomStates(input: { readonly kind: Kind; readonly source: StudioSource; readonly nowMs: number }): Promise<RoomStates> {
  const { kind, source, nowMs } = input;
  // One sound-ledger read for strengths and lessons, settled here so each room reports its failure on its own.
  const ledger = readLedger().then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  const ledgerOf = async () => {
    const r = await ledger;
    if (!r.ok) throw r.error;
    return r.value;
  };
  const rows = await Promise.all([
    held("compose", async () => composeState(source === "fixture" ? await newestFixture() : newestLive(), nowMs)),
    held("cover", async () => coverState(await listCovers())),
    held("hunt", async () => huntState((await readHunts()).hunts.filter((h) => h.kind === kind))),
    held("strengths", async () => strengthsState(providersAtFloor((await ledgerOf()).verdicts, kind, isVersionOnly, MIN_N))),
    held("lessons", async () => lessonsState((await ledgerOf()).lessons.filter((l) => l.kind === kind).length)),
    held("batch", async () => batchState(await newestBatch(kind), kind, nowMs)),
    held("release", () => releases(source)),
  ]);
  const out: Partial<Record<Room, RoomState>> = {};
  for (const [room, state] of rows) if (state !== null) out[room] = state;
  return out;
}
