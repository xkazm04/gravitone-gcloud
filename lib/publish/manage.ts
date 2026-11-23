// A CHANNEL ACCOUNT'S OWN FACE (spark youtube-channel-fleet WP2): its description, keywords and country, and its
// banner. Pure over the `fetch` and TokenProvider it is handed; pipeline/publish.mts `channel-set` and `banner`
// are its callers, DRY unless `--live`. No `import "server-only"` mark, for ./stats.ts's reason (the CLI runs
// under `npx tsx`, where the mark throws).
//
// THE TRAP IS THE UPDATE. channels.update replaces the WHOLE part it is sent: a brandingSettings sent with only a
// description deletes the channel's keywords, country and banner (the API reference: "if your request does not
// specify a value for a property that already has a value, the property's existing value will be deleted"). So
// every write here is read-modify-write - channels.list part=brandingSettings, the change merged over what came
// back, the whole part sent - and `mergeBranding` is the one function that decides what the PUT carries.
//
// A DRY RUN plans: the requests it would send, Authorization stripped, with the merge shown over the settings the
// dry run could not read (`current: null`). The banner's size rule is checked from the file's own header BEFORE
// any request, dry or live, so a refusal costs nothing.

import { err, errorMessage, ok, type Result } from "@gt/domain/errors";

import { imageDims, imageFormat } from "../foundry/extract/imageDims.ts";

import type { TokenProvider } from "./oauth.ts";
import { YT_API, YT_UPLOAD } from "./youtube.ts";

export type ManageWire = { readonly token: TokenProvider; readonly fetch?: typeof fetch };

/** A request as planned or sent, never with its Authorization header. */
export type PlannedCall = { readonly method: "GET" | "PUT" | "POST"; readonly url: string; readonly body?: unknown };

export type BrandingSettings = { readonly channel?: Record<string, unknown>; readonly image?: Record<string, unknown>; readonly [k: string]: unknown };

export type ChannelChanges = { readonly description?: string; readonly keywords?: string; readonly country?: string };

/** YouTube's banner floor and ceiling (channelBanners.insert): 2048x1152 at least, 6 MB at most, PNG or JPEG. */
export const BANNER_MIN = { width: 2048, height: 1152 } as const;
export const BANNER_MAX_BYTES = 6 * 1024 * 1024;

export const brandingReadUrl = `${YT_API}/channels?part=brandingSettings&mine=true`;
export const brandingUpdateUrl = `${YT_API}/channels?part=brandingSettings`;
export const bannerInsertUrl = `${YT_UPLOAD}/channelBanners/insert?uploadType=media`;

/** What a change refuses before any request: a country that is not two letters. */
export function changesProblem(c: ChannelChanges): string | null {
  if (c.description === undefined && c.keywords === undefined && c.country === undefined) return "nothing to change (--description, --keywords or --country)";
  if (c.country !== undefined && !/^[A-Z]{2}$/.test(c.country)) return `--country ${c.country} is not a two-letter region code (CZ, US)`;
  return null;
}

/** The whole brandingSettings part to send: `current` with only the named fields replaced, every other kept. */
export function mergeBranding(current: BrandingSettings | null, c: ChannelChanges, image?: Record<string, unknown>): BrandingSettings {
  const base = current ?? {};
  const channel = { ...(base.channel ?? {}), ...(c.description === undefined ? {} : { description: c.description }), ...(c.keywords === undefined ? {} : { keywords: c.keywords }), ...(c.country === undefined ? {} : { country: c.country }) };
  return { ...base, channel, ...(image === undefined ? {} : { image: { ...(base.image ?? {}), ...image } }) };
}

/** Why `bytes` cannot be a banner, with its numbers, or null. */
export function bannerProblem(bytes: Uint8Array): string | null {
  const format = imageFormat(bytes);
  if (format !== "image/png" && format !== "image/jpeg") return "a banner is a PNG or a JPEG";
  if (bytes.length > BANNER_MAX_BYTES) return `the banner is ${(bytes.length / 1_048_576).toFixed(1)} MB; YouTube takes 6 MB at most`;
  const d = imageDims(bytes);
  if (d === null) return "the banner's header reads no size";
  if (d.width < BANNER_MIN.width || d.height < BANNER_MIN.height) return `the banner is ${d.width}x${d.height}; YouTube takes ${BANNER_MIN.width}x${BANNER_MIN.height} at least`;
  return null;
}

async function send(wire: ManageWire, call: PlannedCall, what: string, raw?: { bytes: Uint8Array; type: string }): Promise<Result<Record<string, unknown>>> {
  let res: Response;
  try {
    const access = await wire.token.getAccessToken();
    const headers: Record<string, string> = { Authorization: `Bearer ${access}` };
    let body: BodyInit | undefined;
    if (raw !== undefined) {
      headers["Content-Type"] = raw.type;
      body = new Uint8Array(raw.bytes);
    } else if (call.body !== undefined) {
      headers["Content-Type"] = "application/json; charset=UTF-8";
      body = JSON.stringify(call.body);
    }
    res = await (wire.fetch ?? globalThis.fetch)(call.url, { method: call.method, headers, redirect: "manual", ...(body === undefined ? {} : { body }) });
  } catch (e) {
    return err("unavailable", `${what}: ${errorMessage(e)}`);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: unknown } };
  if (!res.ok) return err(res.status === 401 ? "unauthenticated" : "unavailable", `${what} refused: ${typeof json.error?.message === "string" ? json.error.message : `http ${res.status}`}`);
  return ok(json);
}

/** The token's one channel and its brandingSettings as they stand. */
export async function readBranding(wire: ManageWire): Promise<Result<{ id: string; branding: BrandingSettings }>> {
  const r = await send(wire, { method: "GET", url: brandingReadUrl }, "channels.list");
  if (!r.ok) return r;
  const items = Array.isArray(r.value["items"]) ? (r.value["items"] as { id?: unknown; brandingSettings?: unknown }[]) : [];
  const item = items[0];
  if (items.length !== 1 || item === undefined || typeof item.id !== "string") return err("refused", `channels.list returned ${items.length} channels for this token, not one`);
  const b = item.brandingSettings;
  return ok({ id: item.id, branding: b !== null && typeof b === "object" ? (b as BrandingSettings) : {} });
}

export type ManageOutcome = { readonly calls: readonly PlannedCall[]; readonly branding: BrandingSettings };

/** Read, merge, write the whole part. `dry`: the plan only, no request. */
export async function setChannel(c: ChannelChanges, o: { readonly dry: true } | { readonly dry: false; readonly wire: ManageWire }, image?: Record<string, unknown>): Promise<Result<ManageOutcome>> {
  if (o.dry) {
    const branding = mergeBranding(null, c, image);
    return ok({ calls: [{ method: "GET", url: brandingReadUrl }, { method: "PUT", url: brandingUpdateUrl, body: { id: "<the channel channels.list returns>", brandingSettings: branding } }], branding });
  }
  const read = await readBranding(o.wire);
  if (!read.ok) return read;
  const branding = mergeBranding(read.value.branding, c, image);
  const put: PlannedCall = { method: "PUT", url: brandingUpdateUrl, body: { id: read.value.id, brandingSettings: branding } };
  const wrote = await send(o.wire, put, "channels.update");
  if (!wrote.ok) return wrote;
  return ok({ calls: [{ method: "GET", url: brandingReadUrl }, put], branding });
}

/** channelBanners.insert, then the returned url set as brandingSettings.image.bannerExternalUrl (read-modify-write). */
export async function setBanner(bytes: Uint8Array, o: { readonly dry: true } | { readonly dry: false; readonly wire: ManageWire }): Promise<Result<ManageOutcome>> {
  const problem = bannerProblem(bytes);
  if (problem !== null) return err("invalid", problem);
  const type = imageFormat(bytes) ?? "image/png";
  const insert: PlannedCall = { method: "POST", url: bannerInsertUrl, body: `<${bytes.length} bytes ${type}>` };
  if (o.dry) {
    const set = await setChannel({}, o, { bannerExternalUrl: "<the url channelBanners.insert returns>" });
    return set.ok ? ok({ calls: [insert, ...set.value.calls], branding: set.value.branding }) : set;
  }
  const up = await send(o.wire, insert, "channelBanners.insert", { bytes, type });
  if (!up.ok) return up;
  const url = up.value["url"];
  if (typeof url !== "string" || url === "") return err("unavailable", "channelBanners.insert returned no url");
  const set = await setChannel({}, o, { bannerExternalUrl: url });
  return set.ok ? ok({ calls: [insert, ...set.value.calls], branding: set.value.branding }) : set;
}
