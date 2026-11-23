declare const run: () => void;
declare const later: () => Promise<void>;
declare const isAppError: (e: unknown) => boolean;
declare const r: { ok: false; error: Error };
declare const log: (e: unknown) => void;
export const a = (e: unknown): boolean => isAppError(e) || e instanceof TypeError;
export function b(): never {
  throw r.error;
}
export function c(): number {
  try {
    run();
    return 1;
  } catch {
    /* drop: the probe's answer is "absent" */
  }
  try {
    run();
  } catch (e) {
    log(e);
  }
  return 0;
}
export function d(): void {
  void later().catch((e: unknown) => log(e));
  void later().catch(() => undefined /* drop: a warm-up; the real call reports */);
  throw new Error("a bare Error outside the core packages is not this gate's");
}
export function kept(): void {
  try {
    run();
  } catch {
    // recorded in the baseline beside this fixture
  }
}
