/** ms ミリ秒待つ */
export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** ms ミリ秒、同期で待つ（同期の関数の中で待つときだけ使う） */
export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
