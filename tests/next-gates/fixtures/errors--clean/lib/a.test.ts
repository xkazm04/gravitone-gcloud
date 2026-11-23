declare const r: { ok: false; error: Error };
export function t(): never {
  throw new Error(r.error.message);
}
