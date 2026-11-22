class AppError extends Error {}
export const f = (e: unknown): boolean =>
  e instanceof AppError;
