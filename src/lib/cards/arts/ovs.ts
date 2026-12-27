import { P, r1, TAU } from '../draw';

export const loop = 5;

/* オーバーサンプリング: 矩形波の倍音（奇数倍、31 次まで）をバーで並べる。灰色の範囲は表せない周波数で、そこにある倍音（輪郭）は
   fs / 2 と 0 で折り返して赤いバーになる。倍率を 1 倍（fs = 18.6 f）から 2 倍に上げると、折り返すのは高い倍音だけになり、
   残る赤いバーも低くなる。小さい絵で見えるように、高さは 1/h の代わりに 1/h の 0.7 乗にした（ページのしくみの図と同じ） */
const X0 = 3,
  F0 = 6,
  BASE = 44,
  W = 2.9;
const bar = (x: number, h: number): string => `M${r1(x - W / 2)} ${BASE}V${r1(BASE - h)}h${W}V${BASE}Z`;
export function art(t: number): string {
  /* 1 倍と 2 倍で少し止まる往復 */
  const w = -Math.cos((TAU * t) / loop) * 1.5,
    u = (Math.max(-1, Math.min(1, w)) + 1) / 2,
    B = 9.3 * F0 * (1 + u);
  let ok = '',
    bad = '',
    ghost = '';
  for (let h = 1; h <= 31; h += 2) {
    const f = h * F0,
      H = 40.5 / h ** 0.7;
    if (f <= B) ok += bar(X0 + f, H);
    else {
      if (f < 111) ghost += bar(X0 + f, H);
      const r = f % (2 * B);
      bad += bar(X0 + Math.max(1.5, r > B ? 2 * B - r : r), H);
    }
  }
  const xb = r1(X0 + B),
    o = r1(Math.max(0, 1 - 4 * u));
  return (
    P('fc', `M${xb} 3H116V${BASE}H${xb}Z`, ' style="opacity:.22"') +
    P('c t', ghost) +
    P('fr', bad) +
    P('fb', ok) +
    P('c', `M4 ${BASE}H116`) +
    (o ? `<g opacity="${o}">${P('c', 'M69 33Q60 11 50 29.5M49 23.8L49.8 30L55.4 27.4')}</g>` : '')
  );
}
