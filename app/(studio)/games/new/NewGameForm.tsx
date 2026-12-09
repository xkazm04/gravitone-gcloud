"use client";

// A NEW GAME, STEP ONE: the working title and the slug its folder takes. The slug follows the title until the owner
// types one of their own. The rules are the store's (lib/games/store.ts createGame, the game door): a refusal comes
// back in their own sentence. A template (Dating, Visual novel, ...) switches its mechanics on as the game is made. On a game
// made, the concepts step of the same address takes over (`?slug=`).
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field } from "@gt/ui/components/field/Field.tsx";

import { GAME_MAX } from "@gt/domain/game";
import { MECHANIC_TEMPLATES } from "@gt/domain/gameMechanics";

import type { ActionResult } from "../../../_server/actionCore.ts";
import type { CreateInput } from "./actions.ts";
import { ConceptSlots } from "./ConceptCards.tsx";
import { gameSlugOf, SLUG_MAX } from "./slug.ts";
import { Steps } from "./Steps.tsx";
import s from "./new.module.css";

type Create = (input: CreateInput) => Promise<ActionResult<{ readonly slug: string }>>;

export function NewGameForm({ create }: { readonly create: Create }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [ownSlug, setOwnSlug] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [template, setTemplate] = useState<string>();
  const shownSlug = ownSlug ? slug : gameSlugOf(title);
  const n = title.trim().length;

  async function submit(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await create({ slug: shownSlug, title, ...(template === undefined ? {} : { template }) });
      if (!r.ok) setError(r.error.error);
      else router.push(`/games/new?slug=${encodeURIComponent(r.value.slug)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <h1 className={s.title}>New game</h1>
        <Steps at="title" />
      </header>
      <form
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className={s.line}>
          <Field label="working title" value={title} onChange={setTitle} maxLength={GAME_MAX.title + 20} placeholder="The Lantern Quarter" autoFocus />
          <Chip label={`≤ ${GAME_MAX.title}`} value={n} tone={n === 0 ? "neutral" : n > GAME_MAX.title ? "rose" : "emerald"} casing="lower" name={`${n} characters, at most ${GAME_MAX.title}`} />
        </div>
        <div className={s.line}>
          <Field
            label="slug"
            value={shownSlug}
            onChange={(v) => {
              setOwnSlug(true);
              setSlug(v);
            }}
            maxLength={SLUG_MAX + 16}
          />
          <span className={s.mono}>{`/games/${shownSlug}`}</span>
        </div>
        <div className={s.foot} role="group" aria-label="template" data-role="templates">
          {MECHANIC_TEMPLATES.map((t) => (
            <Chip key={t.id} label={t.name} casing="lower" tone={template === t.id ? "cyan" : "neutral"} pressed={template === t.id} onPress={() => setTemplate((x) => (x === t.id ? undefined : t.id))} />
          ))}
          <span className={s.mono}>{MECHANIC_TEMPLATES.find((t) => t.id === template)?.what ?? "no mechanics"}</span>
        </div>
        {error !== undefined && <ErrorLine message={error} live />}
        <div className={s.foot}>
          <Button label="Create game" tone="emerald" solid pending={busy} disabled={shownSlug === "" || n === 0} submit />
          <Button label="Cancel" href="/games" />
        </div>
      </form>
      <ConceptSlots />
    </main>
  );
}
