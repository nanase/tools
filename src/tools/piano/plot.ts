/**
 * 表示窓に描く SVG の組み立て（DOM に依存しない）: 響板の応答（対数の周波数軸）と、ハンマーの力。
 * 音の波形とスペクトラムはギターと同じもの（lib/acoustics/plot.ts）を使う
 */

export { OH, specPlot, wavePlot } from '@lib/acoustics/plot';

import type { BoardSound } from '@lib/acoustics/piano/board';
import type { BoardData } from '@lib/acoustics/piano/board-data';
import { bridgeAdmittance } from '@lib/acoustics/piano/model';
import { KEYS } from '@lib/acoustics/piano/strings';
import { type Mag, RESP_H, type ResponseCurves, ResponsePlot } from '@lib/acoustics/response-plot';
import { fmt } from '@lib/num/format';
import { niceStep } from '@lib/plot/axis';
import { DV, SW } from '@lib/ui/scope';

/* ---------- 響板の応答: 20 Hz – 10 kHz、10 × 6 div ---------- */
export const BH = RESP_H;
/** 縦軸の上端 [dB]: CH1 アドミタンス（dB re 1 s/kg）、CH2 音圧（dB re 1 Pa/N） */
export const Y1_TOP = -30,
  Y2_TOP = -10;
const R = new ResponsePlot({
  f0: 20,
  f1: 10000,
  y1Top: Y1_TOP,
  y2Top: Y2_TOP,
  n: 500,
  ticks: [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
});
/** 鍵 k（0 から）の駒を押したときの、アドミタンス [s/kg] と、聴く位置の音圧 ÷ 力 [Pa/N]（左右の 2 乗平均） */
export interface BoardResp {
  y: Mag;
  p: Mag;
}
export function boardResp(b: BoardSound, k: number): BoardResp {
  const o = new Float64Array(4);
  return {
    y: (f) => Math.hypot(...bridgeAdmittance(b.d, k, k, 2 * Math.PI * f, b.d.eta)),
    p: (f) => {
      b.at(k, 2 * Math.PI * f, 0, o, 0);
      return Math.hypot(...o) / Math.SQRT2;
    },
  };
}
/** 1 kHz より下のモードの数と、すべての鍵の駒で平均したアドミタンスの実部 [s/kg]（100 Hz〜1 kHz を対数で等分） */
export function boardFacts(d: BoardData): { modes: number; mean: number } {
  const N = 60;
  let s = 0;
  for (let k = 0; k < KEYS; k++)
    for (let i = 0; i < N; i++) s += bridgeAdmittance(d, k, k, 200 * Math.PI * 10 ** ((i + 0.5) / N), d.eta)[0];
  return { modes: d.f.reduce((n, f) => n + +(f < 1000), 0), mean: s / (KEYS * N) };
}

/** 目盛り（ビルド時に使う） */
export function boardGrid(): string {
  return R.grid();
}

/** 駒のアドミタンスと音圧の周波数特性。fs はマークを付ける部分音の周波数 */
export function boardPlot(r: BoardResp, fs: readonly number[]): ResponseCurves {
  return R.plot(r.y, r.p, fs);
}

/** 横位置 x のカーソルの縦線と読み */
export function boardRead(r: BoardResp, x: number): { d: string; text: string } {
  return R.read(x, r.y, r.p);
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
