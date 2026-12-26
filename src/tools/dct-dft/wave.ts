/** 結果の絵で指した 1 点が表す波。写真の上に重ねる縞を作る */
import { clamp } from '@lib/num/clamp';
import type { Side } from './msg';

/** 波の番号。DFT は写真の幅と高さの中のくり返しの回数（負は逆向き）、DCT はその 2 倍 */
export interface Spot {
  u: number;
  v: number;
}

/** 結果の絵の上の位置（0〜1）にある波 */
export function spotAt(kind: Side, n: number, x: number, y: number): Spot {
  const at = (p: number): number => clamp(Math.floor(p * n), 0, n - 1) - (kind ? 0 : n / 2);
  return { u: at(x), v: at(y) };
}
/** 波の、結果の絵の上の位置（0〜1）。画素の真ん中を指す */
export function placeOf(kind: Side, n: number, { u, v }: Spot): [x: number, y: number] {
  const at = (k: number): number => (k + 0.5) / n + (kind ? 0 : 0.5);
  return [at(u), at(v)];
}
/** 中心を挟んで反対側にある、同じ縞になる波。DCT と、自分自身が相手になる波では null */
export function mirror(kind: Side, n: number, { u, v }: Spot): Spot | null {
  if (kind) return null;
  /* 端の −n/2 回は、逆向きの n/2 回と同じ波 */
  const back = (k: number): number => (k === -n / 2 ? k : -k || 0),
    m = { u: back(u), v: back(v) };
  return m.u === u && m.v === v ? null : m;
}
/** 写真の幅と同じ長さの中でくり返す回数 */
export const cycles = (kind: Side, { u, v }: Spot): number => Math.hypot(u, v) / (kind ? 2 : 1);

/** 同じ細かさと傾きの波を、もう一方の変換の番号で表す。DCT から DFT へは右下がりの向きで写す */
export function carry(to: Side, n: number, { u, v }: Spot): Spot {
  const at = (k: number): number =>
    to ? Math.min(n - 1, 2 * Math.abs(k)) : clamp(Math.round(k / 2), -n / 2, n / 2 - 1);
  return { u: at(u), v: at(v) };
}

/**
 * 縞の濃さ（−1〜1）を 1 行ずつ求める。x と y は写真の左上の角から測った位置（画素）で、写真の外側にもそのまま続く。
 * DFT は並べた写真と同じくり返しに、DCT は端で折り返した形になる
 */
export function waveRows(
  kind: Side,
  n: number,
  { u, v }: Spot,
  w: number,
  x0: number,
  y0: number,
  step: number,
): (row: number, out: Float32Array) => void {
  /* DFT の波の山は画素の真ん中（角から 0.5）に来る */
  const turn = (k: number, p: number): number => (kind ? (Math.PI * k * p) / n : (2 * Math.PI * k * (p - 0.5)) / n),
    c = Float32Array.from({ length: w }, (_, i) => Math.cos(turn(u, x0 + (i + 0.5) * step))),
    s = Float32Array.from({ length: w }, (_, i) => Math.sin(turn(u, x0 + (i + 0.5) * step)));
  return (row, out) => {
    const a = turn(v, y0 + (row + 0.5) * step),
      cy = Math.cos(a),
      sy = kind ? 0 : Math.sin(a);
    for (let i = 0; i < w; i++) out[i] = c[i] * cy - s[i] * sy;
  };
}

/** 縞 1 本に使う画面の長さの下限（CSS の画素）。これより細かいと、画素の並びと重なって別の粗い縞に見える */
export const FINE = 6;
/** 縞を見分けられる拡大の倍率。1 ならそのまま写真に重ね、4 以上なら拡大した窓に出す。scale は写真の 1 画素の長さ */
export function zoomFor(n: number, count: number, scale: number): number {
  const wide = (m: number): boolean => scale * m * n >= FINE * count;
  if (wide(1)) return 1;
  let m = 4;
  while (!wide(m)) m *= 2;
  return m;
}
