import type { EventData } from "@gt/domain/event";
import type { ProductionId } from "@gt/domain/production";
import type { GameVoiceOwner } from "@gt/producers/production-voices/define";

// WHO A CASTING ROUND CASTS FOR (spark games S2 WP4): a production's role, or a game's (lib/games/cast.ts). The keys a
// round's job id, receipt line, run and request are made from, so ./productionVoices.ts reads one owner, not two.

/** Who a round casts for: a production's role, or a game's (`owner`, lib/games/cast.ts). Exactly one. */
export type VoiceRoundOwner = { readonly productionId: ProductionId; readonly owner?: never } | { readonly owner: GameVoiceOwner; readonly productionId?: never };

/** The key a round's job id and receipt line are made from: the production id, or `game-<slug>`. */
export const voiceOwnerKey = (o: { readonly productionId?: string | undefined; readonly owner?: GameVoiceOwner | undefined }): string => o.productionId ?? `game-${o.owner?.slug ?? "unowned"}`;

/** The run a round's jobs serve, as the Runs view groups them. */
export const voiceRunOf = (o: { readonly productionId?: string | undefined; readonly owner?: GameVoiceOwner | undefined }, roundId: string): string => (o.owner === undefined ? `production:${o.productionId ?? ""}/${roundId}` : `game:${o.owner.slug}/voices-${roundId}`);

/** The request's owner keys, as written: `productionId` or `owner`, never both. */
export const ownerData = (o: { readonly productionId?: string | undefined; readonly owner?: GameVoiceOwner | undefined }): EventData => (o.owner === undefined ? { productionId: o.productionId ?? "" } : { owner: { ...o.owner } });
