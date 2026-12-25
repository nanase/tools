/** 衛星ごとに決まった 0 と 1 の並び（C/A 符号）と、図に出す時刻の書き方 */

/** 並びの長さ [個] */
export const LENGTH = 1023;
/** 衛星 1 の並び。IS-GPS-200N の 3.3.2.3: G1 と、2 段目と 6 段目を足した G2 の排他的論理和 */
export const CHIPS: readonly number[] = (() => {
  const g1 = Array<number>(10).fill(1),
    g2 = Array<number>(10).fill(1),
    out: number[] = [];
  for (let i = 0; i < LENGTH; i++) {
    out.push(g1[9] ^ g2[1] ^ g2[5]);
    g1.unshift(g1[2] ^ g1[9]);
    g1.pop();
    g2.unshift(g2[1] ^ g2[2] ^ g2[5] ^ g2[7] ^ g2[8] ^ g2[9]);
    g2.pop();
  }
  return out;
})();
/**
 * 図の時刻 0 に作るマスの、並びの中の位置。
 * ずらす前や途中で偶然そろって見えにくい位置を探して選んだ（ほかの所での一致は 63 % まで）
 */
const START = 694;
/** 図の k 番のマス。0 が 12:00:00.000 に作るマス */
export const chip = (k: number): number => CHIPS[(((k + START) % LENGTH) + LENGTH) % LENGTH];
/** 図の 1 マスの長さ [ms]。実際は約 0.001 ms（1023 個で 1 ms） */
export const CELL = 5;

/** 受信機の並びを s [ms] 動かしたとき、t0 [ms] から届いた所までのマスのうち、同じになっている割合 */
export function agree(s: number, tau: number, t0: number): number {
  let n = 0,
    same = 0;
  for (let t = t0; t < tau + CELL; t += 0.5) {
    n++;
    if (chip(Math.floor((t - tau) / CELL)) === chip(Math.floor((t - s) / CELL))) same++;
  }
  return same / n;
}

/** 12:00:00 から ms ミリ秒の時刻。前なら 11:59:59 */
export function clock(ms: number): string {
  const m = Math.round(ms);
  return m < 0 ? `11:59:59.${1000 + m}` : `12:00:00.${String(m).padStart(3, '0')}`;
}
/** 秒に直した長さ。0.067 の形 */
export const sec = (ms: number): string => (Math.max(0, Math.round(ms)) / 1000).toFixed(3);
/** 図の中で使う、丸めた光の速さ [km/s] */
export const LIGHT = 300000;
/** ms ミリ秒で光が進む距離。100 km に丸める */
export const km = (ms: number): string => (Math.round((ms * LIGHT) / 1000 / 100) * 100).toLocaleString('en-US');
