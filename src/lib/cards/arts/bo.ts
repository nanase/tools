/**
 * 計算量のオーダー: 左に O(nᵏ)、右に同じ式の線。k を 2 → 3 → 2 → 1 と替え、黄の線がその形へ曲がる。
 * k = 1 では指数の部品が外れ、O(n) と破線の空きになる。灰の線は残りの式
 */
import { cut, ease, mod, P, pl } from '../draw';

export const loop = 8;

/** 数字の線分 [x1, y1, x2, y2]。中心が原点で、幅 5・高さ 8 */
const NUM: Record<number, number[][]> = {
  2: [
    [-2.6, -4, 2.6, -4],
    [2.6, -4, 2.6, 0],
    [2.6, 0, -2.6, 0],
    [-2.6, 0, -2.6, 4],
    [-2.6, 4, 2.6, 4],
  ],
  3: [
    [-2.6, -4, 2.6, -4],
    [2.6, -4, 2.6, 4],
    [-2.6, 4, 2.6, 4],
    [-1.6, 0, 2.6, 0],
  ],
};
const KS = [2, 3, 2, 1];
/** 横は n = 0〜NMAX、縦は 0〜TOP */
const NMAX = 5,
  TOP = 14,
  X = (n: number): number => 75 + (41 * n) / NMAX,
  Y = (v: number): number => 44 - (40 * v) / TOP;
const curve = (k: number): string => {
  const hi = Math.min(NMAX, TOP ** (1 / k)),
    p: [number, number][] = [];
  for (let i = 0; i <= 18; i++) p.push([X((hi * i) / 18), Y(((hi * i) / 18) ** k)]);
  return pl(p);
};
const BOX = 'x="-6.6" y="-6.6" width="13.2" height="13.2" rx="2.4"';

export function art(t: number): string {
  const u = mod(t, loop),
    i = Math.floor(u / 2) % 4,
    e = ease((u - 2 * i - 1.2) / 0.8),
    a = KS[i],
    b = KS[(i + 1) % 4],
    k = a + (b - a) * e,
    /* 部品の濃さと、数字の濃さ（替わる瞬間だけ消える） */
    tile = Math.min(1, k - 1),
    num = a > 1 && b > 1 ? Math.abs(2 * e - 1) : 1,
    sh = a === 1 || (b > 1 && e > 0.5) ? b : a;
  let s =
    P('c w', 'M17.8 28C17.8 22 15 18.4 10.8 18.4S3.8 22 3.8 28S6.6 37.6 10.8 37.6S17.8 34 17.8 28Z') +
    P('c w', 'M26.6 12C21.4 19 21.4 36 26.6 43M61 12C66.2 19 66.2 36 61 43') +
    P('c w', 'M30.6 37V23M30.6 28C32.4 22 40.4 21.4 40.4 28.6V37') +
    '<g transform="translate(51 17)">';
  if (tile < 1) s += `<g opacity="${(1 - tile).toFixed(2)}"><rect class="b d" ${BOX}/></g>`;
  if (tile > 0)
    s += `<g opacity="${tile.toFixed(2)}"><rect class="fa" ${BOX}/><g opacity="${num.toFixed(2)}">${cut(NUM[sh])}</g></g>`;
  s += `</g>${P('c', 'M75 3.5V44H116')}`;
  for (const q of [1, 2, 3]) {
    const o = 0.55 * Math.min(1, 2 * Math.abs(q - k));
    if (o > 0) s += P('c', curve(q), ` opacity="${o.toFixed(2)}"`);
  }
  return s + P('a w', curve(k));
}
