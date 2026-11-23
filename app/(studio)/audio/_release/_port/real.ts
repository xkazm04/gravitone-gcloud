import "server-only";

// THE RELEASE TAB'S REAL SIDE (spark audio-distribution, S1; the store since spark studio-to-release WP1): the shelf is
// the kept takes in the sound store (finalized first), the channel rows are the publish readiness the Calendar reads,
// and the releases are the kernel store's records (lib/release/store.ts), newest first. A store that cannot be read
// is said, not shown as an empty catalog. Only YouTube has an adapter today; the four other direct channels are rows
// with that sentence, and the five DSPs are `not-reachable` until a licensed delivery partner is researched (wave 1).
import type { ChannelRow, ShelfTake } from "@gt/domain/release";

import type { ReleaseRecord } from "@gt/domain/release.record";

import { channelReadiness } from "../../../../../lib/publish/channels.ts";
import { shelfOf } from "../../../../../lib/release/shelf.ts";
import { listReleases } from "../../../../../lib/release/store.ts";
import { listTakes } from "../../../../../lib/sound/takes.ts";
import type { ReleasePort, ReleaseRead } from "./port.ts";

/** Every take but the archived (listTakes' default), so a kept take reads whether a master version of it exists. */
async function shelf(): Promise<ShelfTake[]> {
  return shelfOf(await listTakes({}));
}

function channels(): ChannelRow[] {
  const yt = channelReadiness().channels.find((c) => c.id === "youtube");
  const youtube: ChannelRow = {
    id: "youtube",
    kind: "direct",
    state: yt === undefined ? "not-wired" : yt.status === "live" ? "ready" : yt.status === "dry" ? "dry" : "not-wired",
    detail: yt?.note ?? null,
  };
  const others = (["soundcloud", "audius", "mixcloud", "archive"] as const).map((id): ChannelRow => ({ id, kind: "direct", state: "not-wired", detail: "adapter not built" }));
  const dsps = (["spotify", "apple", "amazon", "tidal", "deezer"] as const).map((id): ChannelRow => ({ id, kind: "dsp", state: "not-reachable", detail: "delivery needs a licensed distributor" }));
  return [youtube, ...others, ...dsps];
}

export const realPort: ReleasePort = {
  read: async (): Promise<ReleaseRead> => {
    const stored = await listReleases();
    if (!stored.ok) throw stored.error;
    const records: readonly ReleaseRecord[] = stored.value;
    return { source: "real", artist: "", shelf: await shelf(), records, channels: channels(), mvLooks: [] };
  },
};
