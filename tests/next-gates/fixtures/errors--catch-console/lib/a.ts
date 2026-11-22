declare const run: () => void;
declare const later: () => Promise<void>;
export function f(): void {
  try {
    run();
  } catch (e) {
    console.warn(e);
    return;
  }
}
