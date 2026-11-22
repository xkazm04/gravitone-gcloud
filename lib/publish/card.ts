// A CHANNEL CARD (spark youtube-channel-fleet WP3): what a channel account is meant to look like before it exists,
// kept on its accounts.json row while the status is `card` - the description and keywords YouTube will show, and
// the banner and avatar files the operator (or a /leonardo run) made for it. pipeline/publish.mts `account-add` and
// `card-set` write it through `cardDoor`; `apply-card` pushes it onto the channel once `connect` has proved one.
//
// WHY THE CARD STOPS AT CONNECT. Before connect there is no channel, so the card is the only truth about it and is
// edited freely. After connect the channel IS the truth - the operator may have changed its description in Studio
// the same afternoon - and a second editable copy here would be a stale twin that `apply-card` could push back over
// the real one. So `card-set` refuses a connected or revoked row, and from then on `channel-set` and `banner` speak
// to the live channel directly.
//
// THE AVATAR HAS NO API. channels.update writes brandingSettings, and channelBanners.insert the banner; nothing in
// the Data API sets a profile picture. `applyCard` names it as a manual step with its file, rather than leaving the
// operator to discover that the one image they made never went anywhere.
//
// No `import "server-only"` mark, for ./stats.ts's reason (the CLI runs under `npx tsx`, where the mark throws).

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { parseAt, type Parsed } from "@gt/domain/door";
import { err, errorMessage, ok, type Result } from "@gt/domain/errors";

import { bannerProblem, setBanner, setChannel, type ManageWire, type PlannedCall } from "./manage.ts";

/** YouTube's cap on a channel description, in characters. */
export const CARD_DESCRIPTION_MAX = 1000;

const IMAGE_RE = /\.(png|jpe?g)$/i;
const imageFile = (what: string) => z.string().min(1).regex(IMAGE_RE, `the ${what} is a .png or .jpg file`);

/** The card's fields as stored on the row: every one optional, an absent one an OMITTED key. */
export const cardFieldsSchema = z.object({
  title: z.string().min(1).optional(),
  niche: z.string().min(1).optional(),
  description: z
    .string()
    .min(1)
    .max(CARD_DESCRIPTION_MAX, { error: (i) => `the description is ${String((i.input as string).length)} characters; YouTube takes ${CARD_DESCRIPTION_MAX} at most` })
    .optional(),
  keywords: z.array(z.string().min(1)).min(1).optional(),
  bannerFile: imageFile("banner").optional(),
  avatarFile: imageFile("avatar").optional(),
});
export type CardFields = Parsed<z.output<typeof cardFieldsSchema>>;

/** The CLI's raw card flags, strings as typed; an absent flag is an absent key. */
export type CardInput = { readonly title?: string; readonly niche?: string; readonly description?: string; readonly keywords?: string; readonly banner?: string; readonly avatar?: string };

/**
 * YouTube's keyword line: space-separated, a keyword of several words in double quotes (`data "stat reels"`).
 * Parsed into the list the card keeps, so a phrase stays one keyword and `keywordsLine` writes it back the same.
 */
export function parseKeywords(raw: string): string[] {
  const out: string[] = [];
  for (const m of raw.matchAll(/"([^"]*)"|(\S+)/g)) {
    const k = (m[1] ?? m[2] ?? "").trim();
    if (k !== "") out.push(k);
  }
  return out;
}

export const keywordsLine = (keywords: readonly string[]): string => keywords.map((k) => (/\s/.test(k) ? `"${k}"` : k)).join(" ");

/**
 * THE DOOR: raw flags in, the card's fields out, or the one sentence that refuses them. A file is stored resolved
 * (the CLI pins its cwd to the repo root, so a relative path is the repo's) and must exist when it is named - a
 * card pointing at a file that is not there would fail only at `apply-card`, after the consent.
 */
export function cardDoor(input: CardInput, exists: (file: string) => boolean = existsSync): Result<CardFields> {
  const t = (v: string | undefined) => (v === undefined ? undefined : v.trim());
  const file = (v: string | undefined) => (v === undefined || v.trim() === "" ? v : path.resolve(v.trim()));
  const keywords = input.keywords === undefined ? undefined : parseKeywords(input.keywords);
  const parsed = parseAt("card", cardFieldsSchema, { title: t(input.title), niche: t(input.niche), description: t(input.description), keywords, bannerFile: file(input.banner), avatarFile: file(input.avatar) });
  if (!parsed.ok) return parsed;
  for (const [what, f] of [["banner", parsed.value.bannerFile], ["avatar", parsed.value.avatarFile]] as const) {
    if (f !== undefined && !exists(f)) return err("invalid", `card: the ${what} file ${f} does not exist`);
  }
  return parsed;
}

/** What `apply-card` reads off a row - structural, so this module needs nothing of ./accounts.ts. */
export type CardRow = { readonly id: string; readonly channelId?: string; readonly status: string; readonly description?: string; readonly keywords?: readonly string[]; readonly bannerFile?: string; readonly avatarFile?: string };

export type AppliedStep = { readonly what: "channel" | "banner"; readonly calls: readonly PlannedCall[] };
export type CardApplied = { readonly steps: readonly AppliedStep[]; readonly manual: readonly string[] };

/** Where the operator sets a channel's picture by hand (Studio > Customization > Profile). */
export const avatarStudioUrl = (channelId: string): string => `https://studio.youtube.com/channel/${channelId}/editing/profile`;

/**
 * Push a CONNECTED account's card onto its channel: description and keywords through `setChannel`, then the
 * banner through `setBanner` - each a read-modify-write of its own, so the banner's write cannot undo the
 * description's. A step the card has nothing for is skipped, not sent empty. The avatar comes back in `manual`.
 */
export async function applyCard(row: CardRow, o: { readonly dry: true } | { readonly dry: false; readonly wire: ManageWire }, read: (file: string) => Promise<Uint8Array> = async (f) => new Uint8Array(await readFile(f))): Promise<Result<CardApplied>> {
  if (row.status !== "connected" || row.channelId === undefined) return err("refused", `${row.id} is ${row.status}, not connected; a card is applied to a channel connect has proved`);
  const manual = row.avatarFile === undefined ? [] : [`avatar: no API sets a profile picture; upload ${row.avatarFile} at ${avatarStudioUrl(row.channelId)}`];
  if (row.description === undefined && row.keywords === undefined && row.bannerFile === undefined) {
    return manual.length ? ok({ steps: [], manual }) : err("invalid", `${row.id}'s card has nothing to apply (card-set needs a status of card; channel-set and banner write the live channel)`);
  }
  // the banner's bytes are read and checked BEFORE the description is written, so a bad file refuses the whole apply
  let bytes: Uint8Array | null = null;
  if (row.bannerFile !== undefined) {
    try {
      bytes = await read(row.bannerFile);
    } catch (e) {
      return err("invalid", `cannot read the banner ${row.bannerFile}: ${errorMessage(e)}`);
    }
    const problem = bannerProblem(bytes);
    if (problem !== null) return err("invalid", `${row.bannerFile}: ${problem}`);
  }
  const steps: AppliedStep[] = [];
  if (row.description !== undefined || row.keywords !== undefined) {
    const changes = { ...(row.description === undefined ? {} : { description: row.description }), ...(row.keywords === undefined ? {} : { keywords: keywordsLine(row.keywords) }) };
    const set = await setChannel(changes, o);
    if (!set.ok) return set;
    steps.push({ what: "channel", calls: set.value.calls });
  }
  if (bytes !== null) {
    const b = await setBanner(bytes, o);
    if (!b.ok) return steps.length ? err(b.error.code, `the description and keywords were ${o.dry ? "planned" : "written"}; the banner was not: ${b.error.message}`) : b;
    steps.push({ what: "banner", calls: b.value.calls });
  }
  return ok({ steps, manual });
}
