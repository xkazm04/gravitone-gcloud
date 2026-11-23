// /games/<slug>/play?from=s-N - THE PLAYER'S LINK (spark games S2 WP6b; S3 P0): the player is an overlay over the
// Production Room now, so this address opens the room with the player open on that screen (the start without
// `from`). The room's own address for it is `?play=`; both stay linkable. Nothing is read here: a game that does not
// exist is the room's 404, a screen it lacks opens the player on the start.
import { redirect } from "next/navigation";

const SCREEN = /^s-[0-9]{1,5}$/;

export default async function PlayPage({ params, searchParams }: { readonly params: Promise<{ readonly slug: string }>; readonly searchParams: Promise<{ readonly from?: string | readonly string[] }> }) {
  const { slug } = await params;
  const { from } = await searchParams;
  const at = typeof from === "string" && SCREEN.test(from) ? from : "";
  redirect(`/games/${slug}?play=${at}${at === "" ? "" : `#${at}`}`);
}
