/** ms ミリ秒待つ */
export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
