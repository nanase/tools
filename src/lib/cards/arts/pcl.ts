import { gbDot, mod, P, pl, r1, TAU } from '../draw';

/* 車は 1 秒に 1 歯（12°）進む。15 歯で半回転し、30 枚の歯も 4 本のスポークも初めの絵に重なる */
export const loop = 15;
/* リコイル式の脱進機の大写し。形はページのがんぎ車（30 枚歯）とアンクルと同じで、歯が落ちて少し押し戻される動きも
   ページの計算（1 往復 1 秒を 48 等分）から写した。歯を受けている爪を橙にする */
const D = Math.PI / 180,
  PIV = 16.97,
  S = 2.42,
  CX = 60,
  CY = 51.6,
  /** [振れ角（反時計回りが正）, がんぎ車の進み]（度） */
  // biome-ignore format: 表
  TAB: [number, number][] = [
    [0.01, 0], [0.58, 0.7], [1.14, 1.43], [1.68, 2.32], [2.2, 2.62], [2.67, 2.01], [3.1, 1.47], [3.47, 1.02],
    [3.79, 0.64], [4.03, 0.35], [4.21, 0.14], [4.32, 0.02], [4.35, -0.02], [4.3, 0.03], [4.18, 0.17], [3.99, 0.4],
    [3.73, 0.7], [3.41, 1.09], [3.02, 1.56], [2.59, 2.11], [2.11, 2.74], [1.59, 3.43], [1.04, 4.19], [0.48, 5.01],
    [-0.09, 5.89], [-0.66, 6.82], [-1.22, 7.8], [-1.76, 10.11], [-2.27, 9.49], [-2.74, 9.03], [-3.16, 8.62], [-3.53, 8.27],
    [-3.83, 7.99], [-4.07, 7.78], [-4.24, 7.62], [-4.34, 7.54], [-4.36, 7.52], [-4.3, 7.57], [-4.17, 7.68], [-3.97, 7.86],
    [-3.7, 8.11], [-3.37, 8.42], [-2.98, 8.79], [-2.53, 9.23], [-2.05, 9.72], [-1.53, 10.27], [-0.98, 10.86], [-0.41, 11.51],
  ],
  BODY: [number, number][] = [
    [-0.01, 3.04],
    [-12.44, -8.01],
    [-11.08, -8.4],
    [-9.87, -8.51],
    [-8.66, -8.41],
    [-7.67, -8.17],
    [-9.15, -6.65],
    [-1.22, -1.71],
    [-0.64, -2],
    [0, -2.1],
    [0.64, -2],
    [1.22, -1.71],
    [8.48, -6.11],
    [8.7, -9.25],
    [11.21, -6.89],
  ],
  /** 左の爪・右の爪 */
  LP = BODY.slice(1, 7),
  RP = BODY.slice(12);
const W = (x: number, y: number): [number, number] => [CX + S * x, CY - S * y];
export function art(t: number): string {
  /* 止まっている絵は、左の爪が歯を受けて押し戻し始めた所 */
  const f = mod(t + 0.13, 1) * 48,
    i = Math.floor(f),
    w = f - i,
    n = Math.floor(mod(t + 0.13, loop)),
    a = TAB[i],
    b = i < 47 ? TAB[i + 1] : [TAB[0][0], 12],
    th = (a[0] + (b[0] - a[0]) * w) * D,
    adv = (a[1] + (b[1] - a[1]) * w + 4.21 + 12 * n) * D,
    an = (p: [number, number][]): string =>
      `${pl(p.map(([x, y]) => W(x * Math.cos(th) - y * Math.sin(th), PIV + x * Math.sin(th) + y * Math.cos(th))))}Z`;
  /* がんぎ車。下は画面の外で切れる */
  const teeth: [number, number][] = [];
  for (let k = 0; k < 30; k++) {
    const q = 132 * D - k * 12 * D - adv;
    for (const [r, d] of [
      [9.4, 8.15],
      [12, 0],
      [9.4, 1.53],
    ])
      teeth.push(W(r * Math.cos(q - d * D), r * Math.sin(q - d * D)));
  }
  let s = '';
  /* 振り子の竿は車の後ろを通る */
  const rod = (l: number): [number, number] => W(Math.sin(th) * l, PIV - Math.cos(th) * l);
  s += P('c', pl([W(0, PIV), rod(16)]));
  let sp = '';
  for (let k = 0; k < 4; k++) {
    const q = k * (TAU / 4) - adv + 0.4;
    sp += pl([W(3.2 * Math.cos(q), 3.2 * Math.sin(q)), W(7.9 * Math.cos(q), 7.9 * Math.sin(q))]);
  }
  const ring = (r: number): string => {
    const [x, y] = W(-r, 0);
    return `M${r1(x)} ${r1(y)}a${r1(r * S)} ${r1(r * S)} 0 1 0 ${r1(2 * r * S)} 0a${r1(r * S)} ${r1(r * S)} 0 1 0 ${r1(-2 * r * S)} 0Z`;
  };
  s += P('fa', `${pl(teeth)}Z${ring(7.9)}`, ' fill-rule="evenodd"') + P('a', sp + ring(3.2));
  /* アンクル */
  s += P('hd', an(BODY)) + P('fc', an(BODY), ' style="opacity:.35"') + P('c', an(BODY));
  const hot = i >= 3 && i < 27 ? LP : RP;
  s += P('ka', an(hot)) + gbDot('fs', ...W(0, PIV), 1.9);
  return s;
}
