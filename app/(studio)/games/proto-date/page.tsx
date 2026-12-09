// /games/proto-date - THROWAWAY (spark dating-sim S1 /prototype): the live date scene's three directions on one fixture.
// TODO(prototype, 2026-12-16): consolidate the date scene's directions and delete this route.
import type { Metadata } from "next";

import { DateProto } from "./DateProto.tsx";

export const metadata: Metadata = { title: "Gravitone · Date scene" };

export default function DateProtoPage() {
  return <DateProto />;
}
