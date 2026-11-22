# Publishing to YouTube: the channel fleet

The calendar (kernel slots, `@gt/kernel/slots`) publishes through `pipeline/publish.mts` and the worker's
`publish-tick` timer, which run the same function. Since spark `youtube-channel-fleet` (2026-11-21/22) a slot can
name a **channel account**; a slot without one publishes through the legacy environment account
(`YOUTUBE_REFRESH_TOKEN`), exactly as before. Every command below is `npx tsx pipeline/publish.mts <verb>`; `--json`
on any of them prints one JSON document. Exit 0 ok, 1 the operation failed, 2 usage or invalid input.

## Dry by default

| Path | Goes live only when |
|---|---|
| a slot's publish (`tick`, `publish`) | `PUBLISH_MODE=live` AND the OAuth client is set AND a token is held AND not `GRAVITONE_DRY_ONLY=1` |
| `stats`, `channel-set`, `banner`, `apply-card` | `--live` AND not `GRAVITONE_DRY_ONLY=1` |
| `connect` | always live: a browser consent and one `channels.list` - run by the operator, never by a test or timer |

A dry run prints the requests it would send, never the `Authorization` header. Uploads are `private` (the
project is unverified; `assertPrivate` in `lib/publish/youtube.ts` refuses anything else).

## Accounts and cards

`lib/publish/accounts.ts`. Two files under `YOUTUBE_ACCOUNTS_DIR` (else `<foundry-out>/youtube/`), both gitignored:
`accounts.json` (the rows, safe to print) and `secrets.json` (`{ [id]: { refreshToken } }`, mode 0o600, read only
by the token provider). Tokens are not in the kernel store.

An account's id is `yt:<handle lower-cased>`, minted once at `account-add` and kept if the handle is renamed.
Status: `card` (planned, never connected) · `connected` (a token is held, `channelId` proved) · `revoked`.
A slot may name only a `connected` account; `schedule` and `draft` refuse a card or a revoked one.

A **card** is the channel as data before it exists (`lib/publish/card.ts`): `title`, `niche`, `description`
(at most 1000 characters, YouTube's cap), `keywords` (a list; on the wire a space-separated line with multi-word
keywords in double quotes), `bannerFile`, `avatarFile` (a `.png`/`.jpg` that must exist when named; stored as an
absolute path, a relative one resolved against the repo root). An absent field is an absent key.

```bash
npx tsx pipeline/publish.mts accounts
npx tsx pipeline/publish.mts account-add <handle> [--title "..."] [--niche "..."] [--description "..."] [--keywords 'a "b c"'] [--banner <file>] [--avatar <file>]
npx tsx pipeline/publish.mts card-set <id|handle> [the same flags]
```

`card-set` replaces the named fields and keeps the rest. It is refused once the account is connected or revoked:
from then on the live channel is the truth, and `channel-set` / `banner` write it.

## Creating a channel

YouTube has no channel-creation API. The repo-local skill `/yt-channel <handle>` (`.claude/skills/yt-channel/SKILL.md`)
creates ONE brand channel in the operator's signed-in Chrome, with the operator present, from the card's title and
handle, reads the new `UC...` id, and hands back for `connect` and `apply-card`. It stops at any captcha, phone/SMS
check, password prompt or unusual-activity page. Google caps an account at 100 channels; a channel's name and
handle can be changed later in YouTube Studio.

## Connect

```bash
npx tsx pipeline/publish.mts connect <handle|id>
npx tsx pipeline/publish.mts disconnect <id>
```

`lib/publish/oauth.ts` + `lib/publish/connect.ts`: a loopback PKCE consent (installed-app flow) for the scopes
`youtube.upload`, `youtube.force-ssl` and `yt-analytics.readonly`, sent with `prompt=select_account consent` -
without `select_account` Google reused the default channel (2026-11-21: @kazi004 came back for @Gravitonetest).
The new refresh token is then spent once on `channels.list?mine=true`; the answer must be exactly one channel
whose handle is the account's (and, on a reconnect, whose id is the one it had). Any other answer saves nothing.

The OAuth consent screen (project imshr) is in **Testing**: only listed test users can consent and a refresh token
expires after **7 days**, after which the account needs `connect` again. Publishing the app to production is a
Console step owed by the operator. `disconnect` drops the local token only; the grant is removed at
https://myaccount.google.com/permissions.

## Drafts

```bash
npx tsx pipeline/publish.mts draft --reel <slug> --kind short|video --account <id> [--at <ISO>] [--silent]
```

`lib/publish/draft.ts`. The kind picks the reel's face: `short` = the phone face, `video` = the desktop face. YouTube
files a vertical or square upload of 180 s or less as a Short (there is no API flag), so the file is probed and a
`short` that is landscape or over 180 s is refused, as is a `video` that is not landscape. The source is the face's
release copy; `--silent` takes the face's silent master. Words come from the reel's `film/publish.json`, else from
`reel.json`'s idea (`derived: true`). The slot records `youtubeKind`; reel drafts upload in category **27**
(Education), other slots in 10 (Music). A reel yields two slots per channel, one per kind.

A reel released through its stops reaches the same place without `draft`: the release keep with a channel,
`npx tsx pipeline/reel-act.mts verdict <slug> release keep --by operator --account <id>` (docs/reel.md, Headless),
lands both release copies with `youtubeKind` on that account. Use one road per reel: a kept release lands
`reel-<slug>-<face>` and a `draft` lands `reel-<slug>-<face>-<sha8>`, two exports of the same bytes, and nothing
refuses the second - the reel would go out twice.

## Stats

```bash
npx tsx pipeline/publish.mts stats [--account <id>] [--live]
```

`lib/publish/stats.ts`: `channels.list` statistics plus YouTube Analytics `reports.query` for lifetime and the last
28 days. An unknown number is `null` (a hidden subscriber count, a withheld metric), printed `—`, never 0. The
latest reading per account is kept in `stats.json` beside the accounts; a dry run prints the last reading.

## The channel's face

```bash
npx tsx pipeline/publish.mts channel-set <id> [--description "..."] [--keywords 'a "b c"'] [--country CC] [--live]
npx tsx pipeline/publish.mts banner <id> --file <png|jpg> [--live]
npx tsx pipeline/publish.mts apply-card <id> [--live]
```

`lib/publish/manage.ts`. `channels.update` replaces the whole `brandingSettings` part, so every write reads it first
and sends it back with only the named fields changed. A banner is PNG/JPEG, at least 2048x1152, at most 6 MB,
checked from the file header before any request; `channelBanners.insert` then sets `image.bannerExternalUrl`.

`apply-card` pushes a connected account's card: description and keywords (`setChannel`), then the banner
(`setBanner`), skipping a step the card has nothing for. The banner is checked before the description is written.
The avatar has no API; it is printed as `by hand · avatar: ...` with the file and the Studio URL
(`https://studio.youtube.com/channel/<id>/editing/profile`).

## On the Floor

The month (`/floor`, the Calendar's surface) lists each account under the youtube row of its channel readiness:
standing chip, subscriber/view/video tallies (unknown is a dash) and the age of the last stats read. A slot names its
account's handle and whether it is a Short or a Video.

## One new channel, end to end

1. `account-add <handle> --title ... --description ... --keywords ... --banner ... --avatar ...`
2. `/yt-channel <handle>` - the channel created in the browser, its id read
3. `connect <handle>` - the operator picks the new channel in Google's picker
4. `apply-card <handle>`, then `apply-card <handle> --live`; upload the avatar by hand
5. `draft --reel <slug> --kind short --account <id>` (and `--kind video`)
