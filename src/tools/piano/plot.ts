/**
 * 表示窓に描く SVG の組み立て（DOM に依存しない）: 響板の応答（対数の周波数軸）と、ハンマーの力。
 * 音の波形とスペクトラムはギターと同じもの（lib/acoustics/plot.ts）を使う
 */

import { C, cabs } from '@lib/num/complex';

export { OH, specPlot, wavePlot } from '@lib/acoustics/plot';

import { admittance, type Board, pressure } from '@lib/acoustics/piano/soundboard';
import { type Mag, RESP_H, type ResponseCurves, ResponsePlot } from '@lib/acoustics/response-plot';
import { fmt } from '@lib/num/format';
import { niceStep } from '@lib/plot/axis';
import { DV, SW } from '@lib/ui/scope';

/* ---------- 響板の応答: 20 Hz – 10 kHz、10 × 6 div ---------- */
export const BH = RESP_H;
/** 縦軸の上端 [dB]: CH1 アドミタンス（dB re 1 s/kg）、CH2 音圧（dB re 1 Pa/N） */
export const Y1_TOP = -40,
  Y2_TOP = 0;
const R = new ResponsePlot({
  f0: 20,
  f1: 10000,
  y1Top: Y1_TOP,
  y2Top: Y2_TOP,
  n: 500,
  ticks: [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
});
/** 駒のアドミタンスと、1 m 先の音圧 ÷ 力の大きさ */
const yOf =
  (b: Board): Mag =>
  (f) =>
    cabs(admittance(b, C.cx(2 * Math.PI * f)));
const pOf =
  (b: Board): Mag =>
  (f) =>
    cabs(pressure(b, f));

/** 目盛り（ビルド時に使う） */
export function boardGrid(): string {
  return R.grid();
}

/** 駒のアドミタンスと音圧の周波数特性。fs はマークを付ける部分音の周波数 */
export function boardPlot(b: Board, fs: readonly number[]): ResponseCurves {
  return R.plot(yOf(b), pOf(b), fs);
}

/** 横位置 x のカーソルの縦線と読み */
export function boardRead(b: Board, x: number): { d: string; text: string } {
  return R.read(x, yOf(b), pOf(b));
}

/** ハンマーの力の波形（弦 1 本ぶん）。dt は 1 点の時間 [s] */
export function forcePlot(F: Float64Array, dt: number): { d: string; axes: string; vd: number; hd: number } {
  const OH = 4 * DV,
    tEnd = F.length * dt;
  let pk = 1e-6;
  for (const v of F) pk = Math.max(pk, v);
  const vd = niceStep(pk / 3.5),
    hd = niceStep(tEnd / 9),
    Y = (v: number) => (OH - (v / vd) * DV).toFixed(1);
  let d = '';
  const n = F.length,
    step = Math.max(1, Math.floor(n / 800));
  for (let i = 0; i < n; i += step) d += `${i ? 'L' : 'M'}${((i * dt) / (10 * hd)) * SW} ${Y(F[i])}`;
  let axes = '';
  for (let i = 0; i <= 10; i += 2)
    axes += `<text x="${i * DV}" y="${OH + 17}" text-anchor="middle">${i ? fmt(i * hd, 's', 3) : '0'}</text>`;
  for (let j = 0; j <= 4; j++)
    axes += `<text x="-8" y="${j * DV + 4}" text-anchor="end">${j === 4 ? '0' : fmt((4 - j) * vd, 'N', 3).replace(' N', '')}</text>`;
  return { d, axes, vd, hd };
}
