declare const run: () => void;
declare const later: () => Promise<void>;
export function f(): void {
  try {
    run();
  } catch {
    // kept
  }
}
export function g(): void {
  void later().catch(() => {});
}
