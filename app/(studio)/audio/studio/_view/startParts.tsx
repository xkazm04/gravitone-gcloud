"use client";
// The pieces every starter look shares (prototype audio-entry): an example ask that goes to the studio agent as
// the person's own words, and the file door that files a suno.com mp3 as a take and says so in the thread.
import { useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { VariantProps } from "../_host/types.ts";
import s from "./startParts.module.css";

export function Example({ text, say, index }: { readonly text: string; readonly say: (t: string) => void; readonly index?: number }) {
  return (
    <button type="button" className={s.example} onClick={() => say(text)}>
      {index !== undefined && <span className={s.num}>{String(index + 1).padStart(2, "0")}</span>}
      <span className={s.text}>{text}</span>
    </button>
  );
}

export function BringTake({ bring }: { readonly bring: VariantProps["start"]["bring"] }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className={s.bring}>
      <input
        ref={input}
        type="file"
        accept="audio/*"
        hidden
        aria-label="a take from suno.com"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file === undefined) return;
          setBusy(true);
          setError(null);
          void bring(file).then((refused) => {
            setBusy(false);
            setError(refused);
          });
        }}
      />
      <Button label="Choose an mp3" glyph="up" pending={busy} onPress={() => input.current?.click()} />
      {error !== null && <ErrorLine message={error} live />}
    </span>
  );
}
