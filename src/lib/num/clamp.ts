/** v を [lo, hi] に収める。lo > hi のときは、v によらず hi（Math.min(hi, Math.max(lo, v))） */
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** clamp と同じだが、lo > hi のときは、v によらず lo（Math.max(lo, Math.min(hi, v))） */
export const clampLoWins = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
