declare const run: () => void;
declare const later: () => Promise<void>;
export function f(): void {
  void later()
    .catch(() => undefined);
}
