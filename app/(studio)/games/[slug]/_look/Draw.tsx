"use client";

// THE LOOK'S DRAWS IN THE ROOM (spark games S3 WP-L3): an art style's sample and a HUD's ornaments, each the room's one
// receipt flow (../_room/Ask.tsx: priced first, the receipt in place, confirmed DRY unless armed live) and then its
// job's line (../_room/JobMark.tsx) until it lands, when the room's live feed re-reads the game and the sample or the
// ornaments appear. The press is back after a failed job. A read-only game takes no draw: only a job's line, its error
// verbatim.
import { GameAskButton } from "../_room/Ask.tsx";
import { ornamentsJobOf, sampleJobOf } from "../_room/jobs.ts";
import { JobMark } from "../_room/JobMark.tsx";
import { useLive, useRoom } from "../_room/RoomContext.tsx";
import s from "./inputs.module.css";

function DrawRow({ label, job, ask }: { readonly label: string; readonly job: ReturnType<typeof sampleJobOf>; readonly ask: Parameters<typeof GameAskButton>[0]["ask"] }) {
  const { locked } = useRoom();
  const free = locked === undefined && (job === undefined || job.state === "failed");
  if (!free && job === undefined) return null;
  return (
    <div className={s.draw}>
      {free && <GameAskButton label={label} ask={ask} />}
      <JobMark job={job} />
    </div>
  );
}

export function DrawSample({ artId }: { readonly artId: string }) {
  const { m, acts } = useRoom();
  const live = useLive();
  return <DrawRow label="draw sample" job={sampleJobOf(live.jobs, artId)} ask={() => acts.askArtSample({ slug: m.view.game.slug, artId })} />;
}

export function DrawOrnaments({ hudId }: { readonly hudId: string }) {
  const { m, acts } = useRoom();
  const live = useLive();
  return <DrawRow label="draw ornaments" job={ornamentsJobOf(live.jobs, hudId)} ask={() => acts.askOrnaments({ slug: m.view.game.slug, hudId })} />;
}
