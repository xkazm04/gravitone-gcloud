// THE CARD VERBS of pipeline/publish.mts (spark youtube-channel-fleet WP3): a channel planned as data before it
// exists, and pushed onto the channel once it does. Beside the CLI for fleet.mts's reason (the one file would pass
// the 400-line rule), imported by it after the env is loaded, and by nothing else.
//
//   account-add <handle> [--title t] [--niche n] [--description t] [--keywords "a b"] [--banner <file>] [--avatar <file>]
//   card-set <id> [the same flags]            # while the status is card; refused once connected
//   apply-card <id> [--live]                  # a connected account: description + keywords, banner; avatar by hand
//
// The order a new channel takes is the skill's (.claude/skills/yt-channel): account-add, the channel created in the
// operator's browser, connect, apply-card dry, apply-card --live. `apply-card` is DRY unless `--live` outside
// GRAVITONE_DRY_ONLY=1, like channel-set and banner, whose functions it calls.

import { AppError } from "@gt/domain/errors";
import { dryOnlyFrom } from "@gt/kernel/dryrun";

import { addAccount, connectedAccount, getAccount, setCard, tokenProviderFor, type AccountRow } from "../../lib/publish/accounts.ts";
import { applyCard, cardDoor, type CardInput } from "../../lib/publish/card.ts";

import type { FleetCtx } from "./fleet.mts";

export const CARD_VERBS = ["account-add", "card-set", "apply-card"] as const;

export type CardCtx = FleetCtx & { readonly line: (a: AccountRow) => string };

const CARD_FLAGS = ["title", "niche", "description", "keywords", "banner", "avatar"] as const;

/** The card flags as typed; an absent flag is an absent key. */
function cardInput(c: CardCtx): CardInput {
  const out: Record<string, string> = {};
  for (const f of CARD_FLAGS) {
    const v = c.flag(f);
    if (v !== undefined) out[f] = v;
  }
  return out;
}

const idArg = (c: CardCtx, verb: string): string => (c.args[1] && !c.args[1].startsWith("--") ? c.args[1] : c.usage(`${verb} needs an account handle or id`));

function printCard(c: CardCtx, a: AccountRow) {
  if (c.json) return c.out({ account: a });
  console.log(c.line(a));
  if (a.description !== undefined) console.log(`    description ${a.description.length} chars`);
  if (a.keywords !== undefined) console.log(`    keywords    ${a.keywords.join(" · ")}`);
  if (a.bannerFile !== undefined) console.log(`    banner      ${a.bannerFile}`);
  if (a.avatarFile !== undefined) console.log(`    avatar      ${a.avatarFile}`);
}

export async function cardVerb(cmd: string, c: CardCtx): Promise<void> {
  switch (cmd) {
    case "account-add": {
      const handle = idArg(c, "account-add");
      const fields = c.must(cardDoor(cardInput(c)));
      return printCard(c, c.must(addAccount({ handle, ...fields })));
    }
    case "card-set": {
      const a = c.must(getAccount(idArg(c, "card-set")));
      const fields = c.must(cardDoor(cardInput(c)));
      return printCard(c, c.must(setCard(a.id, fields)));
    }
    case "apply-card": {
      const a = c.must(connectedAccount(idArg(c, "apply-card")));
      const live = c.args.includes("--live") && !dryOnlyFrom(process.env);
      const token = live ? (tokenProviderFor(a.id) ?? c.fail(new AppError("unauthenticated", `${a.id} holds no token (npx tsx pipeline/publish.mts connect ${a.handle})`))) : null;
      const r = c.must(await applyCard(a, token === null ? { dry: true } : { dry: false, wire: { token } }));
      if (c.json) return c.out({ live, account: a.id, steps: r.steps, manual: r.manual });
      console.log(`${live ? "sent" : "dry"} · apply-card ${a.id}`);
      for (const s of r.steps) {
        console.log(`  ${s.what}`);
        for (const call of s.calls) console.log(`    ${call.method} ${call.url}${call.body === undefined ? "" : `\n      ${JSON.stringify(call.body)}`}`);
      }
      for (const m of r.manual) console.log(`  by hand · ${m}`);
      return;
    }
    default:
      c.usage(`unknown command: ${cmd}`);
  }
}
