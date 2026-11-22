---
name: yt-channel
version: 0.1.0
memory: none
category: Publishing
description: Create ONE new YouTube brand channel for the operator, with the operator present, from a channel card in the accounts registry - drive the operator's signed-in Chrome (Claude-in-Chrome tools) through YouTube's "Create a channel" form with the card's name and handle, read the new channel id, then hand back for `connect` (the operator's consent click) and `apply-card` (description, keywords, banner; the avatar by hand). One channel per invocation, never a loop; stops at any captcha, phone/SMS check, password prompt or unusual-activity page. Wraps pipeline/publish.mts account-add / card-set / accounts / connect / apply-card. Invoke with /yt-channel <handle>.
argument-hint: "<handle>"
allowed-tools: Read, Bash, PowerShell, mcp__claude-in-chrome__tabs_context_mcp, mcp__claude-in-chrome__tabs_create_mcp, mcp__claude-in-chrome__navigate, mcp__claude-in-chrome__read_page, mcp__claude-in-chrome__find, mcp__claude-in-chrome__form_input, mcp__claude-in-chrome__computer, mcp__claude-in-chrome__get_page_text
---

# yt-channel: one card in, one connected channel out

The operator's doc is `docs/publish.md` (the fleet: cards, connect, drafts, stats, branding). This skill is the
one step the API cannot do: **creating the channel**. YouTube has no channel-creation endpoint, so it is made in
the operator's own signed-in browser, by this session, while the operator watches.

## Hard rules (read before the first click)

1. **One channel per invocation.** Create the one channel the argument names, then stop. Never loop, never take
   a second card, never run unattended or on a schedule. If the operator is not answering, stop.
2. **Stop and hand back** - do not attempt, solve, retry or bypass - at any of: a captcha or "I'm not a robot",
   a phone number or SMS code, a password or "verify it's you" prompt, a passkey or 2-step prompt, an "unusual
   activity" / "something went wrong" / account-locked page. Say what is on the screen and wait for the operator.
3. **Never type a password**, never read one out, never touch a password field.
4. **Only the create form.** Do not change account settings, privacy, monetisation, email, or another channel.
   Do not click anything on the page that is not on the path below.
5. **A taken handle is the operator's call.** If YouTube says the handle is unavailable, stop and ask; never pick
   another one yourself, never accept YouTube's suggestion without the operator's word.
6. **No live API call from this skill** except the operator's own `connect` and `apply-card --live`, each after
   the operator says go. Every other command here is a read or DRY.

Google caps one Google account at **100 channels**. A channel's name and handle can be changed later in
YouTube Studio (Customization > Basic info), so a near-miss is fixable; a wrong account is not - check the
account avatar in the top-right before step 4.

## The checklist

1. **The card.** Read it; make it if it is missing (ask the operator for title, description, keywords, files):

   ```bash
   npx tsx pipeline/publish.mts accounts
   npx tsx pipeline/publish.mts account-add <handle> --title "<name>" --niche "<niche>" --description "<text>" --keywords 'a "two words" c' --banner <png|jpg> --avatar <png|jpg>
   npx tsx pipeline/publish.mts card-set <handle> --description "<text>"   # edits, while the status is card
   ```

   The row must be status `card`. A `connected` row already has its channel: stop, there is nothing to create.
   The banner must be PNG/JPEG, 2048x1152 or larger, at most 6 MB (`apply-card` checks it from the file header).

2. **The browser.** Load the Chrome tools in one ToolSearch call (tabs_context_mcp, tabs_create_mcp, navigate,
   read_page, find, form_input, computer, get_page_text). Read the tab context, open a NEW tab, and confirm with
   the operator which Google account is signed in.

3. **Open** `https://www.youtube.com/channel_switcher` in that tab. Read the page. If a rule-2 page shows, stop.

4. **Create.** Click "Create a channel". In the form, fill the name with the card's `title` and the handle with the
   card's `handle` (without the @). Read the page after typing: if the handle is reported taken, stop (rule 5).
   Show the operator the filled form and get a yes, then click "Create channel".

5. **The channel id.** After creation YouTube switches to the new channel. Read the id (`UC...`, 24 characters)
   from the URL of `https://www.youtube.com/channel/UC...` or from Studio (`https://studio.youtube.com/channel/UC.../`).
   Say it to the operator with the handle YouTube shows. Close nothing else; leave the tab open.

6. **Connect (the operator's step).** Tell the operator to run, themselves:

   ```bash
   npx tsx pipeline/publish.mts connect <handle>
   ```

   Google's consent opens with an account picker and then a channel picker: they pick the NEW channel. The
   connect proves the token controls a channel whose handle is the card's and saves nothing otherwise; read its
   refusal sentence back verbatim if it fails. Check the row: `npx tsx pipeline/publish.mts accounts` - status
   `connected`, and the channel id is the one from step 5. If they differ, stop and say so.

7. **Apply the card**, dry first, then live on the operator's go:

   ```bash
   npx tsx pipeline/publish.mts apply-card <handle>
   npx tsx pipeline/publish.mts apply-card <handle> --live
   ```

   The dry run prints the requests (description + keywords, then the banner). `by hand · avatar: ...` is the one
   step with no API: the operator uploads that file at the Studio URL it names (Customization > Profile).

8. **Done.** Report: handle, channel id, the `apply-card --live` result, and whether the avatar is still owed.
   Then stop. The next channel is a new invocation.

## Facts this rests on

- The consent screen is in Testing: a refresh token lasts 7 days, and only listed test users can consent
  (docs/publish.md `## Connect`). An expired token is a re-`connect`, never a new channel.
- `connect` sends `prompt=select_account consent`; without it Google reused the default channel (measured
  2026-11-21, @kazi004 instead of @Gravitonetest, refused by the probe).
