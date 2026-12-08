/**
 * 音の波形とスペクトラムの SVG の組み立て（DOM に依存しない）。ギター・ピアノ・オルガン・ヴァイオリン・トランペットの表示窓で使う
 */
import { toDb } from '@lib/num/db';
import { fmt, minus } from '@lib/num/format';
import { DV, SW } from '@lib/ui/scope';

/* ---------- 1 回の撥弦の音: 10 × 4 div ---------- */
export const OH = 4 * DV;

/** 1-2-5 の切りのよい値に切り上げる */
const nice = (x: number): number => {
  const e = Math.floor(Math.log10(x)),
    m = x / 10 ** e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * 10 ** e;
};

export interface WavePlot {
  d: string;
  axes: string;
  /** 縦軸の 1 div あたり（フルスケールを 1 とする）と、横軸の 1 div あたり [s] */
  vd: number;
  hd: number;
}

/** 波形: 初めから span 秒ぶん。縦は全体のピークに合わせる */
export function wavePlot(y: Float32Array, fs: number, span: number): WavePlot {
  const n = Math.min(y.length, Math.round(span * fs));
  let pk = 1e-6;
  for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(y[i]));
  const vd = nice(pk / 2),
    mid = OH / 2,
    Y = (v: number) => Math.max(-4, Math.min(OH + 4, mid - (v / vd) * DV)).toFixed(1);
  let d = '';
  if (n <= 2 * SW) for (let i = 0; i < n; i++) d += `${i ? 'L' : 'M'}${((i / n) * SW).toFixed(2)} ${Y(y[i])}`;
  else
    for (let j = 0; j < 2 * SW; j++) {
      const i0 = Math.floor((j / (2 * SW)) * n),
        i1 = Math.floor(((j + 1) / (2 * SW)) * n);
      let lo = Infinity,
        hi = -Infinity;
      for (let i = i0; i < Math.max(i1, i0 + 1); i++) {
        lo = Math.min(lo, y[i]);
        hi = Math.max(hi, y[i]);
      }
      d += `${j ? 'L' : 'M'}${j / 2} ${Y(hi)}L${j / 2} ${Y(lo)}`;
    }
  const hd = span / 10;
  let axes = '';
  for (let i = 0; i <= 10; i += 2)
    axes += `<text x="${i * DV}" y="${OH + 17}" text-anchor="middle">${i ? fmt(i * hd, 's', 3) : '0'}</text>`;
  for (let j = 0; j <= 4; j++) {
    const v = (2 - j) * vd;
    axes += `<text x="-8" y="${j * DV + 4}" text-anchor="end">${v === 0 ? '0' : (v > 0 ? '+' : '') + minus(String(Number(v.toPrecision(3))))}</text>`;
  }
  return { d, axes, vd, hd };
}

/** スペクトラムの縦軸: 上端 0 dB（1 Pa）、30 dB/div（下端 −120 dB） */
export const SP_DIV = 30;
export const spY = (db: number): number => Math.max(-4, Math.min(OH + 4, (-db / SP_DIV) * DV));

/** スペクトラム（パワー P の 0〜N/2 bin、横軸 0〜fmax） */
export function specPlot(P: Float32Array, fs: number, N: number, fmax: number): { d: string; axes: string } {
  const km = Math.min(N / 2, Math.round((fmax / fs) * N)),
    k = SW / km;
  let d = '';
  for (let j = 0; j < 2 * SW; j++) {
    const i0 = Math.ceil(j / (2 * k)),
      i1 = Math.min(km, Math.floor((j + 1) / (2 * k)));
    let hi = -Infinity;
    for (let i = i0; i <= i1; i++) hi = Math.max(hi, P[i]);
    if (hi > -Infinity) d += `${d ? 'L' : 'M'}${j / 2} ${spY(toDb(hi)).toFixed(1)}`;
  }
  let axes = '';
  for (let i = 0; i <= 10; i += 2)
    axes += `<text x="${i * DV}" y="${OH + 17}" text-anchor="middle">${i ? fmt((i / 10) * fmax, 'Hz', 3) : '0'}</text>`;
  for (let j = 0; j <= 4; j++)
    axes += `<text x="-8" y="${j * DV + 4}" text-anchor="end">${j ? minus(String(-j * SP_DIV)) : '0'}</text>`;
  return { d, axes };
}
