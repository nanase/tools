/**
 * 響板の図に使う、形の表（public/piano/<種類>-shape.bin）の読み込みと、揺れの形の計算（DOM に依存しない）。
 * 表には標準の響板の低いモードだけが入る。厚さと木材を変えた響板の形は、BoardData.blend の割合で標準のモードを足して作る。
 * 作り方は design/pages/piano.md の「響板の表」
 */
import { type BoardData, type Entry, openTable } from './board-data';
import { inflate } from './board-vary';
import { KEY_LO } from './strings';

const W2 = 2 * Math.PI;
/** 図に出せる揺れの上限 [Hz]（形の表に入っているモードの上限） */
export const SHAPE_TOP = 1400;

interface Header {
  /** 格子の点の数（x: 低音 → 高音、y: 手前 → 奥。アップライトは上 → 下）と間隔 [m]、モードの数 */
  nx: number;
  ny: number;
  step: number;
  n: number;
  /** 外形の頂点 [m] */
  out: [number, number][];
  /** 鍵ごとの駒の位置と弦の長さ [m]、高音の駒の最も低い鍵（0 から） */
  xb: number[];
  yb: number[];
  len: number[];
  split: number;
  /** 木目の向き [°]、面積 [m²] */
  grain: number;
  area: number;
  at: Entry[];
}
export interface BoardShape extends Omit<Header, 'at'> {
  /** モードごとの、格子の上の形（x × y） */
  w: Float32Array[];
}

export async function parseShape(buf: ArrayBuffer): Promise<BoardShape> {
  const { H, rows } = openTable<Header>(await inflate(buf)),
    { at: _, ...h } = H;
  return { ...h, w: rows('w') };
}

/** 図に出すモードの数（SHAPE_TOP より下で、形を作れるもの） */
export function shownModes(s: BoardShape, B: BoardData): number {
  const top = B.blend ? B.blend.to : s.n;
  let m = 0;
  while (m < top && B.f[m] < SHAPE_TOP) m++;
  return m;
}

/** 鍵 key の駒を、大きさ 1 N・周波数 f [Hz] の力で揺らしたときの、モードごとの変位（実部・虚部） */
export function driven(s: BoardShape, B: BoardData, key: number, f: number): [Float64Array, Float64Array] {
  const n = shownModes(s, B),
    w = W2 * f,
    p = B.pb[key - KEY_LO],
    re = new Float64Array(n),
    im = new Float64Array(n);
  for (let m = 0; m < n; m++) {
    const o = W2 * B.f[m],
      x = o * o - w * w,
      y = B.eta[m] * o * w,
      q = p[m] / (x * x + y * y);
    re[m] = x * q;
    im[m] = -y * q;
  }
  return [re, im];
}

/** モードごとの変位 a から、格子の上の形を作る */
export function field(s: BoardShape, B: BoardData, a: Float64Array, out?: Float32Array): Float32Array {
  const N = s.nx * s.ny,
    o = out ?? new Float32Array(N),
    { blend } = B;
  o.fill(0);
  for (let m = 0; m < s.n; m++) {
    let c = 0;
    if (blend) for (let i = 0; i < a.length; i++) c += blend.vec[m * blend.from + i] * a[i];
    else c = a[m] ?? 0;
    if (!c) continue;
    const w = s.w[m];
    for (let i = 0; i < N; i++) o[i] += c * w[i];
  }
  return o;
}
