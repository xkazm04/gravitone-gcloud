// THE CHANNEL ACCOUNTS - the operator's YouTube channels, one row each, and the refresh token
// each one consented. Server-only (it reads the disk and the process environment).
//
// WHY A FLEET (spark youtube-channel-fleet WP1). The publish seam had ONE account: three
// environment variables (./oauth.ts YOUTUBE_ENV_VARS), so every slot went to whichever channel
// that refresh token happened to control, and nothing on this box could say which that was. The
// spark gives the one CHANNEL (`youtube`, the type) many ACCOUNTS (instances): a slot names its
// account (`@gt/domain/slot` `account`), and each account carries a token minted by a consent
// that PROVED which channel it controls (./connect.ts). The environment's token stays, as the
// legacy account every slot without an `account` still publishes through, unchanged.
//
// TWO FILES, NOT ONE, and NOT THE KERNEL STORE:
//   accounts.json   the rows - safe to print, list and diff; what `publish.mts accounts` reads.
//   secrets.json    `{ [accountId]: { refreshToken } }` - written 0o600 where the OS honours it,
//                   read only by `tokenProviderFor`. Nothing that displays, logs, plans or books
//                   a ledger entry reads it, so a token cannot ride out on a `--json` by accident.
// The kernel store is backed up, snapshotted before every migration and read by every screen; a
// credential has no business in any of that. Both files live under YOUTUBE_ACCOUNTS_DIR, else
// <foundry-out | fixtures-out>/youtube/ - gitignored, like every other output root. Writes are
// tmp + rename, so a crash mid-write leaves the old file, never half a JSON document.
//
// THE ID IS MINTED ONCE. `yt:<handle, lower-cased>` at `account-add`, refused when taken, and
// never re-derived from a handle afterwards: a channel that renames its handle keeps its id, so
// the slots that name it keep their account.

import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

import { parseJsonAt, type Parsed } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";
import { accountIdSchema } from "@gt/domain/slot";

import { outPath } from "../fixtures/roots";

import { cardFieldsSchema, type CardFields } from "./card.ts";

import { RefreshTokenProvider, YOUTUBE_ENV_VARS, type TokenProvider } from "./oauth";

export const YOUTUBE_ACCOUNTS_DIR_VAR = "YOUTUBE_ACCOUNTS_DIR";

export type AccountStatus = "card" | "connected" | "revoked";

/** One channel account. An absent fact is an OMITTED key, never null or "". */
export type AccountRow = {
  /** `yt:<handle-lowercased>`, minted once at add. */
  readonly id: string;
  /** The channel's handle, without the @, as the operator spelled it. */
  readonly handle: string;
  readonly title?: string;
  readonly niche?: string;
  /** The YouTube channel id (`UC...`) - absent until a consent proved it. */
  readonly channelId?: string;
  /** card: planned, never connected · connected: a token is held · revoked: it was dropped. */
  readonly status: AccountStatus;
  readonly connectedAt?: string;
  readonly scopes?: readonly string[];
  /** THE CARD (./card.ts): what the channel should say and show. Edited while `card`; `apply-card` pushes it. */
  readonly description?: string;
  readonly keywords?: readonly string[];
  readonly bannerFile?: string;
  readonly avatarFile?: string;
};

/** YouTube's handle alphabet (letters, digits, `.`, `_`, `-`); case is kept, the id lower-cases it. */
const HANDLE_RE = /^[A-Za-z0-9._-]{1,100}$/;

const rowSchema = z
  .object({
    id: accountIdSchema,
    handle: z.string().regex(HANDLE_RE),
    title: z.string().min(1).optional(),
    niche: z.string().min(1).optional(),
    channelId: z.string().min(1).optional(),
    status: z.enum(["card", "connected", "revoked"]),
    connectedAt: z.iso.datetime().optional(),
    scopes: z.array(z.string().min(1)).optional(),
    description: cardFieldsSchema.shape.description,
    keywords: cardFieldsSchema.shape.keywords,
    bannerFile: cardFieldsSchema.shape.bannerFile,
    avatarFile: cardFieldsSchema.shape.avatarFile,
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.status === "connected" && r.channelId === undefined) ctx.addIssue({ code: "custom", path: ["channelId"], message: "a connected account names its channel" });
  });
const accountsFileSchema = z.object({ accounts: z.array(rowSchema) });
const secretsFileSchema = z.record(accountIdSchema, z.object({ refreshToken: z.string().min(1) }));

export type AccountsEnv = Readonly<Record<string, string | undefined>>;

/** Read per call, so a test or the CLI can point it at a temp dir. */
export function accountsRoot(env: AccountsEnv = process.env): string {
  const dir = env[YOUTUBE_ACCOUNTS_DIR_VAR]?.trim();
  return dir ? path.resolve(dir) : outPath("youtube");
}

const accountsFile = (env: AccountsEnv) => path.join(accountsRoot(env), "accounts.json");
const secretsFile = (env: AccountsEnv) => path.join(accountsRoot(env), "secrets.json");

/** The handle as typed (`@Foo` or `Foo`) without its @, or null when it is not a handle. */
export function normaliseHandle(raw: string): string | null {
  const h = raw.trim().replace(/^@/, "");
  return HANDLE_RE.test(h) ? h : null;
}

export const accountIdOf = (handle: string): string => `yt:${handle.toLowerCase()}`;

function readJson<S extends z.ZodType>(file: string, schema: S, empty: Parsed<z.output<S>>): Result<Parsed<z.output<S>>> {
  if (!existsSync(file)) return ok(empty);
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    return err("unavailable", `cannot read ${file}: ${(e as Error).message}`);
  }
  // a corrupt file is a loud error, never an empty fleet: an empty read would let `account-add` overwrite every row
  return parseJsonAt(file, schema, text);
}

function writeAtomic(file: string, value: unknown, secret: boolean): Result<void> {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", ...(secret ? { mode: 0o600 } : {}) });
    renameSync(tmp, file);
    // the mode on create covers a new file; an existing one is narrowed too (a no-op on Windows, which has no such bits)
    if (secret) chmodSync(file, 0o600);
    return ok(undefined);
  } catch (e) {
    return err("unavailable", `cannot write ${file}: ${(e as Error).message}`);
  }
}

const rows = (env: AccountsEnv): Result<AccountRow[]> => {
  const r = readJson(accountsFile(env), accountsFileSchema, { accounts: [] });
  return r.ok ? ok(r.value.accounts) : r;
};
const putRows = (env: AccountsEnv, accounts: readonly AccountRow[]): Result<void> => writeAtomic(accountsFile(env), { accounts }, false);
const secrets = (env: AccountsEnv) => readJson(secretsFile(env), secretsFileSchema, {});

/** Every account, in the order they were added. Never carries a token. */
export function listAccounts(env: AccountsEnv = process.env): Result<AccountRow[]> {
  return rows(env);
}

/** One account by id, or by handle (`@Foo`, `foo`) - the CLI takes either. */
export function getAccount(idOrHandle: string, env: AccountsEnv = process.env): Result<AccountRow> {
  const all = rows(env);
  if (!all.ok) return all;
  const handle = normaliseHandle(idOrHandle);
  const id = idOrHandle.startsWith("yt:") ? idOrHandle : handle === null ? null : accountIdOf(handle);
  const row = all.value.find((a) => a.id === id) ?? (handle === null ? undefined : all.value.find((a) => a.handle.toLowerCase() === handle.toLowerCase()));
  return row === undefined ? err("not-found", `no account ${idOrHandle} (npx tsx pipeline/publish.mts account-add <handle>)`) : ok(row);
}

/** The account a NEW slot may name: one that can publish. A card or a revoked account would put a slot on the
 *  calendar that can only fail at its hour, so `schedule` and `draft` both refuse it here, with the one sentence. */
export function connectedAccount(idOrHandle: string, env: AccountsEnv = process.env): Result<AccountRow> {
  const row = getAccount(idOrHandle, env);
  if (!row.ok) return row;
  const a = row.value;
  return a.status === "connected" ? row : err("refused", `${a.id} is ${a.status}, not connected (npx tsx pipeline/publish.mts connect ${a.handle})`);
}

/** A new account as a card: planned, not connected. Its id is minted here, once, and must be unused. The card's
 *  fields arrive through ./card.ts `cardDoor` at the CLI; a caller that skips it still passes the row schema. */
export function addAccount(input: { handle: string } & CardFields, env: AccountsEnv = process.env): Result<AccountRow> {
  const handle = normaliseHandle(input.handle);
  if (handle === null) return err("invalid", `'${input.handle}' is not a YouTube handle (letters, digits, . _ -)`);
  const id = accountIdOf(handle);
  if (!accountIdSchema.safeParse(id).success) return err("invalid", `'${input.handle}' does not make an account id`);
  const all = rows(env);
  if (!all.ok) return all;
  if (all.value.some((a) => a.id === id)) return err("conflict", `account ${id} already exists`);
  const { handle: _typed, title: rawTitle, niche: rawNiche, ...card } = input;
  const title = rawTitle?.trim();
  const niche = rawNiche?.trim();
  const fields = cardFieldsSchema.safeParse(card);
  if (!fields.success) return err("invalid", `card: ${fields.error.issues[0]?.message ?? "invalid"}`);
  const row: AccountRow = { id, handle, ...(title ? { title } : {}), ...(niche ? { niche } : {}), status: "card", ...card };
  const put = putRows(env, [...all.value, row]);
  return put.ok ? ok(row) : put;
}

/**
 * Edit a card: the named fields replaced, every other kept. Refused once the row is connected or revoked - the
 * channel is the truth from then on, and `channel-set` / `banner` write it (./card.ts says why).
 */
export function setCard(id: string, fields: CardFields, env: AccountsEnv = process.env): Result<AccountRow> {
  const all = rows(env);
  if (!all.ok) return all;
  const row = all.value.find((a) => a.id === id);
  if (row === undefined) return err("not-found", `no account ${id}`);
  if (row.status !== "card") return err("refused", `${id} is ${row.status}; its card is closed (npx tsx pipeline/publish.mts channel-set ${row.handle} / banner ${row.handle})`);
  if (Object.keys(fields).length === 0) return err("invalid", "nothing to change (--title, --niche, --description, --keywords, --banner or --avatar)");
  const next: AccountRow = { ...row, ...fields };
  const put = putRows(env, all.value.map((a) => (a.id === id ? next : a)));
  return put.ok ? ok(next) : put;
}

export type Connection = { readonly channelId: string; readonly title: string; readonly refreshToken: string; readonly scopes: readonly string[] };

/**
 * Record a PROVEN connection (./connect.ts verifyChannel answered first): the row becomes
 * connected, naming its channel, and the token goes to the secrets file. Refused when the row
 * already names another channel, or another account already holds this one - two accounts on one
 * channel would make "once per account" twice per channel. The secret is written before the row,
 * so a crash between them leaves a token no row trusts yet, never a connected row with no token.
 */
export function saveConnection(id: string, c: Connection, env: AccountsEnv = process.env, now: () => Date = () => new Date()): Result<AccountRow> {
  const all = rows(env);
  if (!all.ok) return all;
  const i = all.value.findIndex((a) => a.id === id);
  const row = all.value[i];
  if (row === undefined) return err("not-found", `no account ${id}`);
  if (row.channelId !== undefined && row.channelId !== c.channelId) return err("refused", `${id} is channel ${row.channelId}; this token controls ${c.channelId}`);
  const other = all.value.find((a) => a.id !== id && a.channelId === c.channelId);
  if (other !== undefined) return err("conflict", `channel ${c.channelId} is already account ${other.id}`);
  const held = secrets(env);
  if (!held.ok) return held;
  const wrote = writeAtomic(secretsFile(env), { ...held.value, [id]: { refreshToken: c.refreshToken } }, true);
  if (!wrote.ok) return wrote;
  const title = row.title ?? (c.title.trim() || undefined);
  const next: AccountRow = { ...row, ...(title === undefined ? {} : { title }), channelId: c.channelId, status: "connected", connectedAt: now().toISOString(), scopes: [...c.scopes] };
  const put = putRows(env, all.value.map((a, j) => (j === i ? next : a)));
  return put.ok ? ok(next) : put;
}

/**
 * Drop an account's token and mark it revoked. The channel id STAYS: a reconnect must prove the
 * same channel. Google's grant is not revoked here (that is a network call, and `disconnect` is
 * a local act); the operator removes the app at https://myaccount.google.com/permissions.
 */
export function revoke(id: string, env: AccountsEnv = process.env): Result<AccountRow> {
  const all = rows(env);
  if (!all.ok) return all;
  const row = all.value.find((a) => a.id === id);
  if (row === undefined) return err("not-found", `no account ${id}`);
  // a card never held a token; marking it revoked would claim a history it does not have
  if (row.status === "card") return err("refused", `${id} is a card and was never connected`);
  const held = secrets(env);
  if (!held.ok) return held;
  const { [id]: _dropped, ...kept } = held.value;
  const wrote = writeAtomic(secretsFile(env), kept, true);
  if (!wrote.ok) return wrote;
  const next: AccountRow = { ...row, status: "revoked" };
  const put = putRows(env, all.value.map((a) => (a.id === id ? next : a)));
  return put.ok ? ok(next) : put;
}

/** The OAuth client the whole fleet consents to: the environment's id and secret (absent = null). */
export function oauthClient(env: AccountsEnv = process.env): { clientId: string; clientSecret: string } | null {
  const [idVar, secretVar] = YOUTUBE_ENV_VARS;
  const clientId = env[idVar]?.trim();
  const clientSecret = env[secretVar]?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/**
 * The token provider for one account, or null - unknown, not connected (a card or revoked), no
 * secret held, or no OAuth client in the environment. Null is a state the caller names to the
 * operator (lib/producers/publish.ts), never a fallback to the legacy account: a slot that names
 * a channel never goes out on another.
 */
export function tokenProviderFor(id: string, env: AccountsEnv = process.env, fetchImpl?: typeof fetch): TokenProvider | null {
  const client = oauthClient(env);
  if (client === null) return null;
  const all = rows(env);
  if (!all.ok) return null;
  if (all.value.find((a) => a.id === id)?.status !== "connected") return null;
  const held = secrets(env);
  const refreshToken = held.ok ? held.value[id]?.refreshToken : undefined;
  if (refreshToken === undefined) return null;
  return new RefreshTokenProvider({ ...client, refreshToken, ...(fetchImpl === undefined ? {} : { fetch: fetchImpl }) });
}

/** How many accounts hold a token right now - the readiness row's question (./channels.ts). A
 *  fleet that cannot be read counts zero: readiness is a state, and the publish names the error. */
export function connectedCount(env: AccountsEnv = process.env): number {
  const all = rows(env);
  if (!all.ok) return 0;
  const held = secrets(env);
  if (!held.ok) return 0;
  return all.value.filter((a) => a.status === "connected" && held.value[a.id] !== undefined).length;
}
