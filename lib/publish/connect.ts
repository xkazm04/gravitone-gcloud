// CONNECTING A CHANNEL ACCOUNT - consent, then the PROBE that exercises the credential, then the
// save. Server-only; `pipeline/publish.mts connect` is its one caller, with the operator present.
//
// WHY A PROBE AND NOT TRUST. Google's consent screen asks the person to pick a channel when their
// Google account owns several (every brand channel is one more choice), and nothing in the token
// response says which one they picked. A token saved on the operator's word is a token that may
// upload the next stat reel to the wrong channel. So the new token is spent once, on
// `channels.list?mine=true`, and the answer must be exactly one channel whose handle is the
// account's - and, for an account that was connected before, whose id is the one it had. Any
// other answer saves NOTHING and says, in one sentence with both values, what came back.
//
// The probe goes through the REFRESH path (a RefreshTokenProvider over the new token), not the
// access token the code exchange also returned: the refresh token is what every later upload
// will spend, so it is the credential worth proving.

import { err, errorMessage, ok, type Result } from "@gt/domain/errors";

import { getAccount, oauthClient, saveConnection, type AccountRow, type AccountsEnv } from "./accounts";
import { consentLoopback, RefreshTokenProvider, YOUTUBE_SCOPES, type ConsentOptions, type Consented, type TokenProvider } from "./oauth";
import { YT_API } from "./youtube";

export type ProvenChannel = { readonly channelId: string; readonly title: string; readonly handle: string };

type ChannelItem = { id?: unknown; snippet?: { title?: unknown; customUrl?: unknown } };

/** The scopes the account needs that the person unticked on Google's granular consent screen. */
export function missingScopes(granted: readonly string[]): string[] {
  return YOUTUBE_SCOPES.filter((s) => !granted.includes(s));
}

/**
 * The verification, pure but for the `fetch` it is handed: which channel does `token` control,
 * and is it `row`'s? Exactly one channel; the same id as a row that already names one; a handle
 * (`snippet.customUrl`, `@name`) equal to the row's, case-insensitively.
 */
export async function verifyChannel(row: AccountRow, token: TokenProvider, fetchImpl: typeof fetch = globalThis.fetch): Promise<Result<ProvenChannel>> {
  let res: Response;
  try {
    const access = await token.getAccessToken();
    res = await fetchImpl(`${YT_API}/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${access}` } });
  } catch (e) {
    return err("unavailable", errorMessage(e));
  }
  const json = (await res.json().catch(() => ({}))) as { items?: unknown; error?: { message?: unknown } };
  if (!res.ok) {
    // Google's own sentence, verbatim (an ErrorLine shows it as it came)
    const why = typeof json.error?.message === "string" ? json.error.message : `http ${res.status}`;
    return err(res.status === 401 ? "unauthenticated" : "unavailable", `channels.list refused: ${why}`);
  }
  const items = Array.isArray(json.items) ? (json.items as ChannelItem[]) : [];
  if (items.length !== 1) {
    return err("refused", items.length === 0 ? `the consented Google account has no YouTube channel; ${row.id} saved nothing` : `the token controls ${items.length} channels, not one; ${row.id} saved nothing`);
  }
  const item = items[0] as ChannelItem;
  const channelId = typeof item.id === "string" ? item.id : "";
  if (channelId === "") return err("refused", `channels.list returned a channel with no id; ${row.id} saved nothing`);
  if (row.channelId !== undefined && row.channelId !== channelId) {
    return err("refused", `${row.id} is channel ${row.channelId}, but the consent picked channel ${channelId}; nothing saved`);
  }
  const customUrl = typeof item.snippet?.customUrl === "string" ? item.snippet.customUrl : "";
  const handle = customUrl.replace(/^@/, "");
  if (handle.toLowerCase() !== row.handle.toLowerCase()) {
    return err("refused", `the consent picked @${handle || "(no handle)"} (${channelId}), not @${row.handle}; pick @${row.handle} on the consent screen, nothing saved`);
  }
  const title = typeof item.snippet?.title === "string" ? item.snippet.title : "";
  return ok({ channelId, title, handle });
}

export type ConnectDeps = {
  /** The consent step; a test replaces it, the CLI runs the real loopback. */
  readonly consent?: (o: ConsentOptions) => Promise<Consented>;
  readonly fetch?: typeof fetch;
  readonly openUrl?: (url: string) => void;
};

/** Consent, verify, save: the whole `connect` verb. LIVE - it talks to Google. Never in a test
 *  without both `consent` and `fetch` replaced. The answer is the row; the token stays on disk. */
export async function connectAccount(idOrHandle: string, env: AccountsEnv = process.env, deps: ConnectDeps = {}): Promise<Result<AccountRow>> {
  const row = getAccount(idOrHandle, env);
  if (!row.ok) return row;
  const client = oauthClient(env);
  if (client === null) return err("unauthenticated", "YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET must be set to connect a channel");
  let consented: Consented;
  try {
    consented = await (deps.consent ?? consentLoopback)({ ...client, scopes: YOUTUBE_SCOPES, ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }), ...(deps.openUrl === undefined ? {} : { openUrl: deps.openUrl }) });
  } catch (e) {
    return err("refused", errorMessage(e));
  }
  const missing = missingScopes(consented.scopes);
  if (missing.length > 0) return err("refused", `the consent did not grant ${missing.join(", ")}; ${row.value.id} saved nothing`);
  const token = new RefreshTokenProvider({ ...client, refreshToken: consented.refreshToken, ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }) });
  const proven = await verifyChannel(row.value, token, deps.fetch);
  if (!proven.ok) return proven;
  return saveConnection(row.value.id, { channelId: proven.value.channelId, title: proven.value.title, refreshToken: consented.refreshToken, scopes: consented.scopes }, env);
}
