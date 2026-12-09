"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";

import { TONE_WORD, type Suggestion } from "./fixture.ts";

// THE PLAYER'S TURN IN A DATE SCENE (spark dating-sim S1): three suggested lines in three tones and a line of their own. Every
// direction draws this one part in its own sheet (classes reply, sugg, tone, own); keys typed in it stay in it.

export const OWN_MAX = 240;

export function Reply({ suggestions, waiting, onSend, name, place = "Your words" }: { readonly suggestions: readonly Suggestion[]; readonly waiting: boolean; readonly onSend: (t: string) => void; readonly name: string; readonly place?: string }) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (text.trim() === "" || waiting) return;
    onSend(text);
    setText("");
  };
  return (
    <div className="reply" data-waiting={waiting || undefined} onKeyDown={(e: KeyboardEvent) => e.stopPropagation()}>
      <ul className="suggs" aria-label={`Say to ${name}`}>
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
        <input value={text} maxLength={OWN_MAX} disabled={waiting} placeholder={place} aria-label={`Say to ${name} in your own words`} onChange={(e) => setText(e.currentTarget.value)} />
        <button type="submit" disabled={waiting || text.trim() === ""} aria-label="Say it">
          ↵
        </button>
      </form>
    </div>
  );
}

/** The hidden values as a feeling, for the non-visual channel and for a direction that names it. Never a number. */
export function feeling(warmth: number): string {
  if (warmth < 0.2) return "cold";
  if (warmth < 0.4) return "guarded";
  if (warmth < 0.6) return "curious";
  if (warmth < 0.85) return "warming";
  return "won over";
}
