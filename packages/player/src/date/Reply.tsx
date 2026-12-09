"use client";

import type { Suggestion } from "@gt/domain/gameHeart";
import { useState, type FormEvent, type Ref } from "react";

import { DATE, TONE_WORD } from "./words.ts";

// THE PLAYER'S TURN IN A DATE SCENE (spark dating-sim WP-D): three suggested lines in three tones and a line of their own.
// While her answer is on its way the suggestions stay where they are, unpressable, and the words typed stay in the field.

export function Reply({ suggestions, waiting, onSend, name, field }: { readonly suggestions: readonly Suggestion[]; readonly waiting: boolean; readonly onSend: (t: string) => void; readonly name: string; readonly field?: Ref<HTMLInputElement> }) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (text.trim() === "" || waiting) return;
    onSend(text);
    setText("");
  };
  return (
    <div className="reply" data-waiting={waiting || undefined}>
      <ul className="suggs" aria-label={DATE.sayTo(name)}>
        {suggestions.map((s) => (
          <li key={s.tone}>
            <button type="button" className="sugg" data-tone={s.tone} disabled={waiting} onClick={() => onSend(s.text)}>
              <span className="tone">{TONE_WORD[s.tone]}</span>
              <span className="text">{s.text}</span>
            </button>
          </li>
        ))}
      </ul>
      <form className="own" onSubmit={submit}>
        <input ref={field} value={text} maxLength={DATE.max} disabled={waiting} placeholder={DATE.place(name)} aria-label={DATE.ownName(name)} onChange={(e) => setText(e.currentTarget.value)} />
        <button type="submit" disabled={waiting || text.trim() === ""} aria-label={DATE.sendName}>
          {DATE.send}
        </button>
      </form>
    </div>
  );
}
