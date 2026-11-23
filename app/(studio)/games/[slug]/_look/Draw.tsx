"use client";

// THE LOOK'S DRAWS (spark games S3 WP-L3): an art style's sample and a HUD's ornaments, each the one receipt flow
// (../_room/Ask.tsx: priced first, the receipt in place, confirmed DRY unless armed live) and then its job's line
// (../_room/JobMark.tsx) until it lands, when a re-read of the game shows the sample or the ornaments. The press is
// back after a failed job, and on a sample that is only a dry stand-in. A read-only game takes no draw: only a job's
// line, its error verbatim. What they read is the look desk's (./desk.tsx): the room's, or the new game's Look step's.
import { Ask, gameAskOf } from "../_room/Ask.tsx";
import type { GameAsk } from "../_room/acts.ts";
import { ornamentsJobOf, sampleJobOf } from "../_room/jobs.ts";
import { JobMark } from "../_room/JobMark.tsx";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { useLookDesk } from "./desk.tsx";
import s from "./inputs.module.css";

function DrawRow({ label, job, ask }: { readonly label: string; readonly job: ReturnType<typeof sampleJobOf>; readonly ask: () => Promise<ActionResult<GameAsk>> }) {
  const desk = useLookDesk();
  const free = desk.locked === undefined && (job === undefined || job.state === "failed");
  if (!free && job === undefined) return null;
  return (
    <div className={s.draw}>
      {free && <Ask label={label} {...gameAskOf(desk, ask)} />}
      <JobMark job={job} />
    </div>
  );
}

export function DrawSample({ artId }: { readonly artId: string }) {
  const desk = useLookDesk();
  return <DrawRow label="draw sample" job={sampleJobOf(desk.jobs, artId)} ask={() => desk.askArtSample({ slug: desk.slug, artId })} />;
}

export function DrawOrnaments({ hudId }: { readonly hudId: string }) {
  const desk = useLookDesk();
  return <DrawRow label="draw ornaments" job={ornamentsJobOf(desk.jobs, hudId)} ask={() => desk.askOrnaments({ slug: desk.slug, hudId })} />;
}
