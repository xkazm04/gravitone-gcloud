// A value whose identity follows its content key, not its arrival (../_live/key.ts says why). The room's server
// re-reads hand over new objects with the same content every few seconds; `hold` keeps the one already held while the
// key is unchanged, so everything memoised on it - the model, the ribbon's paint, the stage's layout - stays put.
import { useState } from "react";

export type Held<T> = { readonly key: string; readonly value: T };

/** Pure: the held value when the key is unchanged, else the new one. */
export function hold<T>(prev: Held<T> | null, value: T, key: string): Held<T> {
  return prev !== null && prev.key === key ? prev : { key, value };
}

/** The hook over `hold`: state adjusted during render, the React rule for a value derived from a changed prop. */
export function useSteady<T>(value: T, key: string): T {
  const [held, setHeld] = useState<Held<T>>(() => ({ key, value }));
  const next = hold(held, value, key);
  if (next !== held) setHeld(next);
  return next.value;
}
