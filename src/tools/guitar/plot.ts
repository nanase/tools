/**
 * 表示窓に描く SVG の組み立て（DOM に依存しない）: 胴の応答（対数の周波数軸）。
 * 1 回の撥弦の音の波形とスペクトラムは lib/acoustics/plot.ts にある
 */

import { admittance, type Body, pressure } from '@lib/acoustics/guitar/body';
import { C, cabs } from '@lib/num/complex';
import { ampDb } from '@lib/num/db';
import { fmt, minus } from '@lib/num/format';
import { logGridSvg } from '@lib/plot/log-grid';
import { DV, SW } from '@lib/ui/scope';

/* ---------- 胴の応答: 50 Hz – 5 kHz、10 × 6 div ---------- */
export const BH = 6 * DV;
const F0 = 50,
  F1 = 5000;
const LX = (f: number): number => (Math.log10(f / F0) / Math.log10(F1 / F0)) * SW;
export const fAtX = (x: number): number => F0 * (F1 / F0) ** (x / SW);
/** 縦軸の上端 [dB] と 1 div あたり [dB]: CH1 アドミタンス（dB re 1 s/kg）、CH2 音圧（dB re 1 Pa/N） */
export const Y1_TOP = -10,
  Y2_TOP = 10;
const DB_DIV = 10;

/** 目盛り（ビルド時に使う） */
export function bodyGrid(): string {
  return logGridSvg(F0, F1, BH, LX);
}

export interface BodyPlot {
  y: string;
  p: string;
  /** 共振の縦線と名前 */
  marks: string;
  /** 弦の部分音の印（下端） */
  partials: string;
  axes: string;
}

const yDb = (db: number, top: number) => Math.max(-6, Math.min(BH + 6, ((top - db) / DB_DIV) * DV));

/** 駒のアドミタンスと音圧の周波数特性。fs は印を付ける部分音の周波数 */
export function bodyPlot(b: Body, fs: readonly number[]): BodyPlot {
  let y = '',
    p = '';
  const n = 400;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * SW,
      f = fAtX(x),
      ya = cabs(admittance(b, C.cx(2 * Math.PI * f), 0)),
      pa = cabs(pressure(b, f));
    y += `${i ? 'L' : 'M'}${x.toFixed(1)} ${yDb(ampDb(ya), Y1_TOP).toFixed(1)}`;
    p += `${i ? 'L' : 'M'}${x.toFixed(1)} ${yDb(ampDb(pa), Y2_TOP).toFixed(1)}`;
  }
  let marks = '';
  for (const [f, l] of [
    [b.fm, 'f₋'],
    [b.fh, 'fₕ'],
    [b.fpl, 'f₊'],
  ] as const) {
    const x = LX(f).toFixed(1);
    marks += `<path class="mkl" d="M${x} 0V${BH}"/><text class="mkt" x="${x}" y="-4" text-anchor="middle">${l}</text>`;
  }
  let partials = '';
  for (const f of fs) if (f > F0 && f < F1) partials += `M${LX(f).toFixed(1)} ${BH}v-7`;
  let axes = '';
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000])
    axes += `<text x="${LX(f).toFixed(1)}" y="${BH + 17}" text-anchor="middle">${fmt(f, 'Hz', 3).replace(' ', '')}</text>`;
  for (let j = 0; j <= 6; j += 2) {
    axes += `<text x="-8" y="${j * DV + 4}" text-anchor="end">${minus(String(Y1_TOP - j * DB_DIV))}</text>`;
    axes += `<text class="r2" x="${SW + 8}" y="${j * DV + 4}">${minus(String(Y2_TOP - j * DB_DIV))}</text>`;
  }
  return { y, p, marks, partials: `<path class="mkp" d="${partials}"/>`, axes };
}
