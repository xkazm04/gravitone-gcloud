"use client";

// The game's player, behind a client-side lazy boundary: the room's first load carries none of @gt/player. It only ever
// opens by a press or a link to it, and it plays in the browser alone (storage, sound, a shadow root), so the server
// draws nothing of it.
import dynamic from "next/dynamic";

import type { PlayerHostProps } from "./PlayerHost.tsx";

const Host = dynamic(() => import("./PlayerHost.tsx").then((m) => m.PlayerHost), { ssr: false });

export const LazyPlayer = (p: PlayerHostProps) => <Host {...p} />;
