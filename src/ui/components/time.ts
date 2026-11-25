/** Secondes entières restantes avant `atMs`, arrondies au-dessus et jamais négatives : 30, 29… puis 1, puis 0. */
export function secondsUntil(atMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((atMs - nowMs) / 1000));
}
