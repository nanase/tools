/**
 * 表示窓に描く SVG の組み立て（DOM に依存しない）: 胴の応答（対数の周波数軸）。
 * 1 回の撥弦の音の波形とスペクトラムは lib/acoustics/plot.ts にある
 */

import { admittance, type Body, pressure } from '@lib/acoustics/guitar/body';
import { type Mag, RESP_H, type ResponseCurves, ResponsePlot } from '@lib/acoustics/response-plot';
import { C, cabs } from '@lib/num/complex';

/* ---------- 胴の応答: 50 Hz – 5 kHz、10 × 6 div ---------- */
export const BH = RESP_H;
/** 縦軸の上端 [dB]: CH1 アドミタンス（dB re 1 s/kg）、CH2 音圧（dB re 1 Pa/N） */
export const Y1_TOP = -10,
  Y2_TOP = 10;
const R = new ResponsePlot({
  f0: 50,
  f1: 5000,
  y1Top: Y1_TOP,
  y2Top: Y2_TOP,
  n: 400,
  ticks: [50, 100, 200, 500, 1000, 2000, 5000],
});
/** 駒のアドミタンス（表板に垂直な偏波）と、1 m 先の音圧 ÷ 力の大きさ */
const yOf =
  (b: Body): Mag =>
  (f) =>
    cabs(admittance(b, C.cx(2 * Math.PI * f), 0));
const pOf =
  (b: Body): Mag =>
  (f) =>
    cabs(pressure(b, f));

/** 目盛り（ビルド時に使う） */
export function bodyGrid(): string {
  return R.grid();
}

export interface BodyPlot extends ResponseCurves {
  /** 共振の縦線と名前 */
  marks: string;
}

/** 駒のアドミタンスと音圧の周波数特性。fs はマークを付ける部分音の周波数 */
export function bodyPlot(b: Body, fs: readonly number[]): BodyPlot {
  const c = R.plot(yOf(b), pOf(b), fs);
  let marks = '';
  for (const [f, l] of [
    [b.fm, 'f₋'],
    [b.fh, 'fₕ'],
    [b.fpl, 'f₊'],
  ] as const) {
    const x = R.x(f).toFixed(1);
    marks += `<path class="mkl" d="M${x} 0V${BH}"/><text class="mkt" x="${x}" y="-4" text-anchor="middle">${l}</text>`;
  }
  return { y: c.y, p: c.p, marks, partials: c.partials, axes: c.axes };
}

/** 横位置 x のカーソルの縦線と読み */
export function bodyRead(b: Body, x: number): { d: string; text: string } {
  return R.read(x, yOf(b), pOf(b));
}
