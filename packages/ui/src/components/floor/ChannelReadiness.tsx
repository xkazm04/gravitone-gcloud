// WHAT EACH CHANNEL CAN DO HERE, NOW (v1 app/calendar/ChannelsTab.tsx, absorbed; the facts come
// from the server's readiness seam, ./schedule.ts ChannelReady). Per channel: its state, each
// variable it needs by NAME with whether it is set (a value never leaves the server, and the
// names arrive as data - `npm run check:bundle` fails a browser chunk that spells one), the
// seam's own note, the headless command that reports it, and its standing from the calendar
// itself: when it last went out, and its last failure in the platform's words
// (outbound-notifications channel-health-tracking: "when did this last work?" is answered from
// the record, so a channel that broke weeks ago is not discovered at the next send). A failure is
// shown only while it stands - "failed ×3" since the last success - so a channel that recovered
// does not wear yesterday's red.
//
// A channel with accounts (youtube, spark youtube-channel-fleet) lists them under its row: the
// handle, its standing, its last stats reading as three tallies (a dash where nobody read it or
// the channel hides it, never 0), and how old that reading is. The age is a plain chip, not a
// StaleBadge: that badge is a live feed's edge (freshness `view`, a live region announcing the
// feed going quiet), and a snapshot the operator reads by `publish.mts stats` has no feed to lose.
//
// Drawn in the month's agenda beside the channel toggles it explains; a toggle carries its
// channel's state word too (./MonthCalendar.tsx).
import { Chip } from "../chip/Chip.tsx";
import type { Tone } from "../chip/tone.ts";
import { ErrorLine } from "../errorline/ErrorLine.tsx";
import { Tally } from "../tally/Tally.tsx";
import { whenUtc } from "./calendar.ts";
import { figure } from "./slot.ts";
import { statsAge, type AccountReady, type ChannelReady, type ChannelState } from "./schedule.ts";
import { SlotMark } from "./SlotRow.tsx";
import s from "./ChannelReadiness.module.css";

export const STATE_WORDS: Readonly<Record<ChannelState, string>> = { live: "live", dry: "dry run", not_wired: "not wired", act: "by approve" };
export const STATE_TONE: Readonly<Record<ChannelState, Tone>> = { live: "emerald", dry: "amber", not_wired: "rose", act: "cyan" };

export const STANDING_TONE: Readonly<Record<AccountReady["standing"], Tone>> = { connected: "emerald", card: "amber", revoked: "rose" };

function Accounts({ channel, accounts, nowMs }: { readonly channel: string; readonly accounts: readonly AccountReady[]; readonly nowMs: number }) {
  return (
    <ul className={s.accounts} aria-label={`${channel} accounts`}>
      {accounts.map((a) => {
        const age = a.statsAt === undefined ? null : statsAge(a.statsAt, nowMs);
        return (
          <li key={a.id} className={s.account} data-account={a.id} data-standing={a.standing}>
            <span className={s.handle}>
              @{a.handle}
              {a.title !== undefined && <small className={s.channelTitle}>{a.title}</small>}
            </span>
            <Chip label={a.standing} tone={STANDING_TONE[a.standing]} casing="lower" />
            <span className={s.counts}>
              <Tally value={figure(a.subscribers)} label="subscribers" />
              <Tally value={figure(a.views)} label="views" />
              <Tally value={figure(a.videos)} label="videos" />
            </span>
            {age !== null && <Chip label={`read · ${age}`} casing="lower" name={`stats read ${age} ago`} />}
          </li>
        );
      })}
    </ul>
  );
}

export function ChannelReadiness({ channels, nowMs }: { readonly channels: readonly ChannelReady[]; readonly nowMs: number }) {
  return (
    <ul className={s.list} aria-label="channel readiness" data-component="ChannelReadiness">
      {channels.map((c) => (
        <li key={c.channel} className={s.row} data-channel={c.channel} data-state={c.state}>
          <div className={s.head}>
            <SlotMark channel={c.channel} />
            <span className={s.name}>{c.channel}</span>
            <Chip label={STATE_WORDS[c.state]} tone={STATE_TONE[c.state]} casing="lower" />
          </div>
          {c.env.length > 0 && (
            <div className={s.env} role="list" aria-label={`${c.channel} variables`}>
              {c.env.map((e) => (
                <span role="listitem" key={e.name}>
                  <Chip label={`${e.name} · ${e.present ? "set" : "unset"}`} tone={e.present ? "emerald" : "rose"} casing="lower" />
                </span>
              ))}
            </div>
          )}
          {c.note !== undefined && <span className={s.note}>{c.note}</span>}
          <div className={s.standing}>
            {c.lastOut !== undefined && <Chip label={`out · ${whenUtc(c.lastOut)}`} casing="lower" />}
            {c.lastFailure !== undefined && <Chip label={`failed${c.lastFailure.inARow > 1 ? ` ×${c.lastFailure.atLeast ? "≥" : ""}${c.lastFailure.inARow}` : ""} · ${whenUtc(c.lastFailure.at)}`} tone="rose" casing="lower" />}
          </div>
          {c.lastFailure !== undefined && <ErrorLine message={c.lastFailure.error} />}
          {c.accounts !== undefined && c.accounts.length > 0 && <Accounts channel={c.channel} accounts={c.accounts} nowMs={nowMs} />}
          <code className={s.cmd}>{c.command}</code>
        </li>
      ))}
    </ul>
  );
}
