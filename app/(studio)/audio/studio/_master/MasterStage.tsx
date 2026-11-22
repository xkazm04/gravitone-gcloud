// THE MASTER STAGE (spark audio-compose-unify S2): `/audio?s=studio&stage=master&take=<id>` - one take mastered with
// tone-1 into a new version stacked on it, the two heard before/after at matched loudness, the kept one carried on to
// Package. WP0 stub: the contract's mount point, filled by WP6 (the job, the A/B, the keep).
import { Empty } from "@gt/ui/components/empty/Empty.tsx";

import type { StudioUrl } from "../url.ts";

export function MasterStage({ url }: { readonly url: StudioUrl }) {
  return <div data-stage="master" data-take={url.take ?? ""}>{url.take === undefined ? <Empty label="no take named" /> : <Empty label="master stage" />}</div>;
}
