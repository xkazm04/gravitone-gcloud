// THE FLEET VERBS of pipeline/publish.mts (spark youtube-channel-fleet WP2), kept beside it because the CLI's one
// file would pass the 400-line rule with them inside. publish.mts owns the process (env, hooks, kernel, exit
// codes) and hands each verb here the same helpers its own verbs use; this module is imported by it, after the
// env is loaded, and by nothing else.
//
//   draft --reel <slug> --kind short|video --account <id> [--at <ISO>] [--silent]
//   stats [--account <id>] [--live]
//   channel-set <id> [--description <t>] [--keywords "a b c"] [--country CC] [--live]
//   banner <id> --file <png|jpg> [--live]
//
// DRY BY DEFAULT, verb by verb. `draft` only plans (a slot; the tick decides at its hour, under PUBLISH_MODE, like
// every slot). `stats`, `channel-set` and `banner` call Google only with `--live` AND outside GRAVITONE_DRY_ONLY=1;
// without it they print the requests they would send, Authorization never among the headers. No verb prints a
// token: the provider is built from secrets.json and spent inside lib/publish, never shown.

import { readFile } from "node:fs/promises";

import { AppError, type Result } from "@gt/domain/errors";
import { youtubeKindSchema } from "@gt/domain/slot";
import { dryOnlyFrom } from "@gt/kernel/dryrun";
import type { Store } from "@gt/kernel/store";
import type { TickDeps } from "@gt/producers/publish/tick";
import { wireSlot } from "@gt/producers/publish/wire";

import { connectedAccount, listAccounts, tokenProviderFor, type AccountRow } from "../../lib/publish/accounts.ts";
import { draftReel } from "../../lib/publish/draft.ts";
import { changesProblem, setBanner, setChannel, type ManageOutcome } from "../../lib/publish/manage.ts";
import { analytics, analyticsUrl, channelStats, readStatsSnapshot, saveStatsSnapshot, statsRanges, type AnalyticsTotals, type ChannelStats } from "../../lib/publish/stats.ts";
import type { TokenProvider } from "../../lib/publish/oauth.ts";
import { YT_API } from "../../lib/publish/youtube.ts";

export const FLEET_VERBS = ["draft", "stats", "channel-set", "banner"] as const;

export type FleetCtx = {
  readonly args: readonly string[];
  readonly json: boolean;
  readonly flag: (name: string) => string | undefined;
  readonly usage: (msg?: string) => never;
  readonly fail: (e: unknown) => never;
  readonly must: <T>(r: Result<T>) => T;
  readonly out: (v: unknown) => void;
  readonly store: () => Store;
  readonly deps: (s: Store) => TickDeps;
  readonly actor: { readonly kind: "operator"; readonly id: string };
  readonly isoAt: (raw: string, what: string) => string;
};

const dash = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : String(v));

/** `--live` outside a dry-only process; GRAVITONE_DRY_ONLY=1 wins over the flag, as it wins over PUBLISH_MODE. */
const liveOf = (c: FleetCtx): boolean => c.args.includes("--live") && !dryOnlyFrom(process.env);

function tokenOf(c: FleetCtx, a: AccountRow): TokenProvider {
  return tokenProviderFor(a.id) ?? c.fail(new AppError("unauthenticated", `${a.id} holds no token (npx tsx pipeline/publish.mts connect ${a.handle})`));
}

const idArg = (c: FleetCtx, verb: string): string => (c.args[1] && !c.args[1].startsWith("--") ? c.args[1] : c.usage(`${verb} needs an account handle or id`));

function printCalls(c: FleetCtx, o: ManageOutcome, live: boolean, what: string) {
  if (c.json) return c.out({ live, calls: o.calls, branding: o.branding });
  console.log(`${live ? "sent" : "dry"} · ${what}`);
  for (const call of o.calls) console.log(`  ${call.method} ${call.url}${call.body === undefined ? "" : `\n    ${JSON.stringify(call.body)}`}`);
}

export async function fleetVerb(cmd: string, c: FleetCtx): Promise<void> {
  switch (cmd) {
    case "draft": {
      const slug = c.flag("reel") ?? c.usage("--reel is required");
      const kind = youtubeKindSchema.safeParse(c.flag("kind") ?? c.usage("--kind is required"));
      if (!kind.success) c.usage(`--kind must be one of ${youtubeKindSchema.options.join(", ")}`);
      const account = c.flag("account") ?? c.usage("--account is required");
      const rawAt = c.flag("at");
      const s = c.store();
      const deps = c.deps(s);
      const d = c.must(
        await draftReel(
          { slug, kind: kind.data, account, ...(rawAt === undefined ? {} : { at: c.isoAt(rawAt, "--at") }), silent: c.args.includes("--silent") },
          { store: s, by: c.actor, ready: () => deps.facts(Date.now()) },
        ),
      );
      const slot = wireSlot(d.slot);
      if (c.json) return c.out({ slot, exportId: d.exportId, face: d.face, source: d.source, silent: d.silent, derived: d.derived, probed: d.probed });
      const size = d.probed.width === undefined ? "" : ` ${d.probed.width}x${d.probed.height ?? "?"}`;
      console.log(`drafted ${slot.id} · ${kind.data} as ${slot.account ?? "—"} · ${slot.publishAt} · ${d.source}${size} ${d.probed.seconds.toFixed(1)} s${d.silent ? " (silent master)" : ""} -> export ${d.exportId}`);
      console.log(`  ${slot.title}${d.derived ? "  (words derived from reel.json idea; no film/publish.json)" : ""}`);
      return;
    }
    case "stats": {
      const live = liveOf(c);
      const one = c.flag("account");
      const accounts = one === undefined ? c.must(listAccounts()).filter((a) => a.status === "connected") : [c.must(connectedAccount(one))];
      if (!live) {
        const held = await readStatsSnapshot();
        const plan = accounts.map((a) => ({ account: a.id, last: held[a.id] ?? null, calls: [`GET ${YT_API}/channels?part=statistics,snippet&mine=true`, `GET ${analyticsUrl({ startDate: "<channel publishedAt>", endDate: "<today>" })}`, `GET ${analyticsUrl({ startDate: "<today-27d>", endDate: "<today>" })}`] }));
        if (c.json) return c.out({ live: false, accounts: plan });
        if (!plan.length) return console.log("  (no connected accounts)");
        for (const p of plan) {
          const l = p.last;
          console.log(`  ${p.account.padEnd(26)} dry · last ${l === null ? "never read" : `${l.at} subs ${dash(l.subscribers)} views ${dash(l.views)} videos ${dash(l.videos)}`}`);
        }
        return;
      }
      const now = new Date();
      const rows: { account: string; channel: ChannelStats; lifetime: AnalyticsTotals | null; last28: AnalyticsTotals | { error: string } }[] = [];
      for (const a of accounts) {
        const wire = { token: tokenOf(c, a) };
        const ch = c.must(await channelStats(wire));
        await saveStatsSnapshot(a.id, { subscribers: ch.subscribers, views: ch.views, videos: ch.videos, at: now.toISOString() });
        const ranges = statsRanges(ch.publishedOn, now);
        const life = ranges.lifetime === null ? null : await analytics(wire, ranges.lifetime);
        const last = await analytics(wire, ranges.last28);
        // an Analytics refusal (a scope unticked at consent) leaves the channel's own counts standing; its sentence is the cell
        rows.push({ account: a.id, channel: ch, lifetime: life === null ? null : life.ok ? life.value : null, last28: last.ok ? last.value : { error: last.error.message } });
      }
      if (c.json) return c.out({ live: true, at: now.toISOString(), accounts: rows });
      for (const r of rows) {
        const l28 = "error" in r.last28 ? `! ${r.last28.error}` : `28d views ${dash(r.last28.views)} min ${dash(r.last28.estimatedMinutesWatched)} subs+ ${dash(r.last28.subscribersGained)}`;
        console.log(`  ${r.account.padEnd(26)} subs ${dash(r.channel.subscribers)} views ${dash(r.channel.views)} videos ${dash(r.channel.videos)} · ${l28}`);
      }
      return;
    }
    case "channel-set": {
      const a = c.must(connectedAccount(idArg(c, "channel-set")));
      const description = c.flag("description");
      const keywords = c.flag("keywords");
      const country = c.flag("country")?.toUpperCase();
      const changes = { ...(description === undefined ? {} : { description }), ...(keywords === undefined ? {} : { keywords }), ...(country === undefined ? {} : { country }) };
      const problem = changesProblem(changes);
      if (problem !== null) c.usage(problem);
      const live = liveOf(c);
      const o = c.must(await setChannel(changes, live ? { dry: false, wire: { token: tokenOf(c, a) } } : { dry: true }));
      return printCalls(c, o, live, `channel-set ${a.id}`);
    }
    case "banner": {
      const a = c.must(connectedAccount(idArg(c, "banner")));
      const file = c.flag("file") ?? c.usage("--file is required");
      const bytes = new Uint8Array(await readFile(file));
      const live = liveOf(c);
      const o = c.must(await setBanner(bytes, live ? { dry: false, wire: { token: tokenOf(c, a) } } : { dry: true }));
      return printCalls(c, o, live, `banner ${a.id}`);
    }
    default:
      c.usage(`unknown command: ${cmd}`);
  }
}
