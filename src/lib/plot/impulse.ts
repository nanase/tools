/**
 * インパルス応答・時間応答の棒グラフ（DOM に依存しない）。biquad・fir・iir・pole-zero の表示窓が使う。
 * - zeroPlace: 値の 0 を縦のどの線に置くか、1 div あたりをいくつにするか
 * - stems: サンプルの縦棒（点の間隔が詰まるときは px ごとの縦線）と先端の点
 * - stemWidth・stemTicks: 縦棒の太さと、縦軸・横軸の目盛りの数値
 * - impPlot: サンプルをそのまま描くインパルス応答（biquad・pole-zero）
 */
import { minus } from '../num/format';
import { DV, nice, SW } from '../ui/scope';

/**
 * 縦 rows div の窓で、値の 0 を下から zj 番目の線に置き、1 div あたり vd にする。
 * mx・mn は値の最大（0 以上）と最小（0 以下）。ほぼ正だけなら 0 を下から 1 div、ほぼ負だけなら上から 1 div、
 * それ以外は中央に置く
 */
export function zeroPlace(mx: number, mn: number, rows: number): { zj: number; vd: number } {
  let zj = rows / 2,
    vd = nice(Math.max(mx, -mn) / (rows / 2 - 0.2));
  const vp = nice(mx / (rows - 1.4)),
    vn = nice(-mn / (rows - 1.4));
  if (mx > 0 && -mn <= vp * 0.95) {
    zj = 1;
    vd = vp;
  } else if (mn < 0 && mx <= vn * 0.95) {
    zj = rows - 1;
    vd = vn;
  }
  if (!(vd > 0) || !Number.isFinite(vd)) vd = 1;
  return { zj, vd };
}

/** 縦棒の太さ。sp はサンプルの間隔（px） */
export const stemWidth = (sp: number): number => (sp >= 4 ? 2 : sp >= 1.5 ? 1.3 : 1);

/**
 * サンプル h[0 … n − 1] の縦棒（path の d）と先端の点（circle の並び）。X・Y は番号・値から座標、y0 は 0 の y、sp はサンプルの間隔（px）。
 * 間隔が 1 px 以上なら 1 本ずつ縦棒にし、6 px 以上なら点も打つ。1 px に複数の点が入るときは、px ごとに 0 を含む最小〜最大の縦線にする
 */
export function stems(
  n: number,
  h: ArrayLike<number>,
  X: (k: number) => number,
  Y: (v: number) => number,
  y0: number,
  sp: number,
): { stem: string; dots: string } {
  let p = '',
    dots = '';
  if (sp >= 1) {
    for (let k = 0; k < n; k++) p += `M${X(k).toFixed(2)} ${y0}V${Y(h[k]).toFixed(2)}`;
    if (sp >= 6)
      for (let k = 0; k < n; k++)
        dots += `<circle class="dt1" cx="${X(k).toFixed(2)}" cy="${Y(h[k]).toFixed(2)}" r="2.3"/>`;
  } else {
    let bx = -1,
      lo = 0,
      hi = 0;
    const out = () => {
      if (bx >= 0) p += `M${bx + 0.5} ${Y(lo).toFixed(1)}V${Y(hi).toFixed(1)}`;
    };
    for (let k = 0; k < n; k++) {
      const b = Math.floor(X(k));
      if (b !== bx) {
        out();
        bx = b;
        lo = Math.min(0, h[k]);
        hi = Math.max(0, h[k]);
      } else {
        lo = Math.min(lo, h[k]);
        hi = Math.max(hi, h[k]);
      }
    }
    out();
  }
  return { stem: p, dots };
}

/** 縦軸の目盛りの数値。0 に近い値は 0、負はマイナス記号。vd は 1 div あたり */
const stemLabel = (v: number, vd: number): string => {
  const r = Number(v.toPrecision(3));
  return Math.abs(r) < vd * 1e-6 ? '0' : minus(String(r));
};

/** 縦軸（rows div。0 は下から zj 番目）と横軸（n = 0 を 1 div 目に置き、d サンプルごと）の目盛りの数値 */
export function stemTicks(rows: number, zj: number, vd: number, d: number): string {
  const H = rows * DV;
  let a = '';
  for (let j = 0; j <= rows; j++)
    a += `<text x="-10" y="${H - j * DV + 4}" text-anchor="end">${stemLabel((j - zj) * vd, vd)}</text>`;
  for (let i = 1; i <= 9; i += 2) a += `<text x="${i * DV}" y="${H + 17}" text-anchor="middle">${(i - 1) * d}</text>`;
  return a;
}

export interface ImpPlot {
  stem: string;
  /** 軸の太さ（点の間隔で変える） */
  width: number;
  dots: string;
  zero: string;
  axes: string;
  /** 縦軸・横軸の 1 div あたり */
  vd: number;
  d: number;
  /** 描く点の数 */
  nEnd: number;
  /** n → x */
  X: (n: number) => number;
}

/** インパルス応答の表示窓の縦の div の数と高さ（周波数特性より低くする） */
export const IR = 4,
  IH = IR * DV;

/** n = 0 を 1 div 目に置き、表示長 L を 8 div に収める。縦軸は応答の符号の偏りで 0 の位置を決める */
export function impPlot(h: Float64Array, N: number, len: number): ImpPlot {
  const L = Math.min(len, N),
    d = L / 8;
  const nEnd = Math.min(N, Math.floor(9 * d) + 1);
  let mx = 0,
    mn = 0;
  for (let n = 0; n < nEnd; n++) {
    if (h[n] > mx) mx = h[n];
    if (h[n] < mn) mn = h[n];
  }
  const { zj, vd } = zeroPlace(mx, mn, IR);
  const y0 = IH - zj * DV,
    Y = (v: number) => y0 - (v / vd) * DV,
    X = (n: number) => DV + (n / d) * DV,
    sp = DV / d;
  const { stem, dots } = stems(nEnd, h, X, Y, y0, sp);
  let a = stemTicks(IR, zj, vd, d);
  a += `<path class="mk1" d="M-8 ${y0 - 5}L-1 ${y0}L-8 ${y0 + 5}Z"/><path class="mk1" d="M${DV - 5} -12L${DV + 5} -12L${DV} -5Z"/>`;
  return {
    stem,
    width: stemWidth(sp),
    dots,
    zero: `M0 ${y0}H${SW}`,
    axes: a,
    vd,
    d,
    nEnd,
    X,
  };
}
