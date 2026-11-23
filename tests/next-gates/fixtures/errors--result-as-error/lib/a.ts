declare const r: { ok: false; error: Error };
export function f(): never {
  throw new Error(r.error.message);
}
