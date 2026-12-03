/**
 * Refuses a command (an HTTP-like `status`, 409 by default) when `ok` is falsy; past it, `ok`
 * holds (TypeScript narrows it).
 */
export function requireGame(ok: unknown, message: string, status = 409): asserts ok {
  if (!ok) throw Object.assign(new Error(message), { status });
}
