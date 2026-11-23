// THE MASTER STAGE (spark audio-compose-unify S2): `/audio?s=studio&stage=master&take=<id>` - one take mastered with
// tone-1 into a new version stacked on it, the two heard before/after at matched loudness, the kept one carried on to
// Package or back to the release it came from. The server reads the view (./read.ts; `source=fixture`: ./fixture.ts,
// the state named by `take`) and hands the client island (./MasterDesk.tsx) the acts (./acts.ts); the fixture side
// gets none, so nothing is written there.
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { studioHref, type StudioUrl } from "../url.ts";
import { keepMasterAct, runMasterAct, swapMasterAct } from "./acts.ts";
import { MasterDesk } from "./MasterDesk.tsx";
import { readMasterView } from "./read.ts";

export async function MasterStage({ url }: { readonly url: StudioUrl }) {
  if (url.take === undefined && url.source !== "fixture") return <div data-stage="master"><Empty label="no take named" /></div>;
  const view = await readMasterView(url);
  if (!view.ok) return <div data-stage="master" data-take={url.take ?? ""}><ErrorLine message={view.error.message} /></div>;
  const acts = url.source === "fixture" ? null : { run: runMasterAct, keep: keepMasterAct, swap: swapMasterAct };
  const wizardHref = url.release === undefined || url.release === null ? null : studioHref({ ...url, stage: "package" });
  return <MasterDesk view={view.value} acts={acts} wizardHref={wizardHref} />;
}
