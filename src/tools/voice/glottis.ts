/**
 * 声帯の音: 声門を通る息の流れの LF モデル（Fant・Liljencrants・Lin 1985）。DOM に依存しない。
 * 形は Fant (1995) の Rd 1 つで決める（小さいほど張った声、大きいほど息まじりの声）。時間は 1 周期を 1 とする
 */
export interface Pulse {
  /** 流れが最大になる時刻・声門が閉じる時刻 */
  tp: number;
  te: number;
  /** 流れの微分（いちばん深い谷を −1 とする） */
  d(t: number): number;
  /** 流れ（1 周期の最大を 1 とする） */
  u(t: number): number;
}
const cache = new Map<number, Pulse>();
export function pulse(rd: number): Pulse {
  const key = Math.round(rd * 100),
    hit = cache.get(key);
  if (hit) return hit;
  const ra = (4.8 * rd - 1) / 100,
    rk = (22.4 + 11.8 * rd) / 100,
    rg = rk / (4 * ((0.11 * rd) / (0.5 + 1.2 * rk) - ra)),
    tp = 1 / (2 * rg),
    te = tp * (1 + rk),
    ta = Math.max(1e-3, ra),
    wg = Math.PI / tp,
    tb = 1 - te;
  let e = 1 / ta;
  for (let i = 0; i < 60; i++) e = (1 - Math.exp(-e * tb)) / ta;
  const x = Math.exp(-e * tb),
    /* 閉じたあとに戻る分の面積 */
    ret = -((1 - x) / e - x * tb) / (e * ta),
    /* 開いている間の面積（谷を −1 にそろえた値）。a について単調 */
    open = (a: number): number => {
      const e0 = -1 / (Math.exp(a * te) * Math.sin(wg * te));
      return (e0 * (Math.exp(a * te) * (a * Math.sin(wg * te) - wg * Math.cos(wg * te)) + wg)) / (a * a + wg * wg);
    };
  let lo = -60,
    hi = 120;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (open(m) + ret > 0) lo = m;
    else hi = m;
  }
  const a = (lo + hi) / 2,
    e0 = -1 / (Math.exp(a * te) * Math.sin(wg * te)),
    d = (t: number): number =>
      t < 0 || t >= 1
        ? 0
        : t < te
          ? e0 * Math.exp(a * t) * Math.sin(wg * t)
          : -(Math.exp(-e * (t - te)) - x) / (e * ta),
    /* 流れは微分を足し込んだ表から読む */
    M = 512,
    tab = new Float64Array(M + 1);
  for (let i = 1; i <= M; i++) tab[i] = tab[i - 1] + (d((i - 1) / M) + d(Math.min(0.99999, i / M))) / (2 * M);
  const top = Math.max(...tab),
    p: Pulse = {
      tp,
      te,
      d,
      u: (t) => {
        const y = (t - Math.floor(t)) * M,
          i = Math.floor(y);
        return Math.max(0, (tab[i] + (tab[Math.min(M, i + 1)] - tab[i]) * (y - i)) / top);
      },
    };
  cache.set(key, p);
  return p;
}
/** 高さのゆっくりした揺れ: Klatt・Klatt (1990) の式 1 の FL = 25 % */
export const flutter = (t: number): number =>
  0.005 * (Math.sin(2 * Math.PI * 12.7 * t) + Math.sin(2 * Math.PI * 7.1 * t) + Math.sin(2 * Math.PI * 4.7 * t));
/** 1 回ごとの周期の揺れと大きさの揺れ（標準偏差）。ふつうの声の周期の揺れは 0.5〜1 %（同じ論文） */
export const JITTER = 0.005,
  SHIMMER = 0.03,
  /** 声に混じる息の雑音の強さ（声帯の音の谷を 1 とする） */
  BREATH = 0.016;
