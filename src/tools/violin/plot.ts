/**
 * 表示窓に描く SVG の組み立て（DOM に依存しない）: 胴の応答（対数の周波数軸）。
 * 音の波形とスペクトラムは、ギターのページと同じもの（lib/acoustics/plot.ts）を使う
 */
import { type Mag, RESP_H, type ResponseCurves, ResponsePlot } from '@lib/acoustics/response-plot';
import { ampDb, ampDbPlus } from '@lib/num/db';
import { fmt, minus } from '@lib/num/format';
import { type Body, radiation, yTop } from './body';

/* ---------- 胴の応答: 100 Hz – 10 kHz、10 × 6 div ---------- */
export const BH = RESP_H;
/** y1Top は CH1 アドミタンス（dB re 1 s/kg）、y2Top は CH2 音圧 ÷ 力（dB re 1 Pa/N）の上端 */
const R = new ResponsePlot({
  f0: 100,
  f1: 10000,
  y1Top: -10,
  y2Top: 10,
  n: 400,
  ticks: [100, 200, 500, 1000, 2000, 5000, 10000],
  curveDb: (a) => ampDbPlus(a, 1e-12),
});
/** 駒の上端の水平のアドミタンス */
const yOf =
  (b: Body): Mag =>
  (f) => {
    const y = yTop(b, f);
    return Math.hypot(y.re, y.im);
  };
/** 水平の力に対する音圧（1.2 m 先、左右の平均のパワー） */
const pOf =
  (b: Body): Mag =>
  (f) => {
    const r0 = radiation(b, f, 0),
      r1 = radiation(b, f, 1);
    return Math.sqrt((r0.re ** 2 + r0.im ** 2 + r1.re ** 2 + r1.im ** 2) / 2);
  };

/** 目盛り（ビルド時に使う） */
export function bodyGrid(): string {
  return R.grid();
}

export interface BodyPlot extends ResponseCurves {
  /** シグネチャモードの縦線と名前 */
  marks: string;
}

/** アドミタンスと音圧の周波数特性。fs はマークを付ける部分音の周波数 */
export function bodyPlot(b: Body, fs: readonly number[]): BodyPlot {
  const c = R.plot(yOf(b), pOf(b), fs);
  let marks = '',
    /* 名前が重ならないように、前の名前から 24 px 以上離す（右へずらす） */
    last = -1e9;
  for (const m of b.raw.filter((r) => r.name).sort((p, q) => p.f - q.f)) {
    const x = R.x(m.f),
      lab = m.name === 'B1-' ? 'B1⁻' : m.name === 'B1+' ? 'B1⁺' : m.name,
      tx = Math.max(x, last + 24);
    last = tx;
    marks += `<path class="mkl" d="M${x.toFixed(1)} 0V${BH}"/><text class="mkt" x="${tx.toFixed(1)}" y="-4" text-anchor="middle">${lab}</text>`;
  }
  return { ...c, marks };
}

/** 横位置 x のカーソルの縦線と読み（周波数の書き方がピアノ・ギターと違うので、R.read は使わない） */
export function bodyRead(b: Body, x: number): { d: string; text: string } {
  const f = R.f(x);
  return {
    d: `M${x.toFixed(1)} 0V${BH}`,
    text: `${fmt(f, 'Hz', 3)}  CH1 ${minus(ampDb(yOf(b)(f)).toFixed(1))} dB  CH2 ${minus(ampDb(pOf(b)(f)).toFixed(1))} dB`,
  };
}
