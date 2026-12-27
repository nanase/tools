/**
 * 響板・胴の応答の図（DOM に依存しない）: 横軸は対数の周波数、CH1 は駒のアドミタンス、CH2 は音圧 ÷ 力。
 * 10 × 6 div の表示窓に描く。ピアノの響板とギター・ヴァイオリンの胴で使う。周波数の範囲・縦軸の上端・点の数・横軸の数字と、
 * 大きさの求め方（偏波や聴く距離）は、楽器ごとに呼ぶ側が渡す
 */

import { ampDb } from '@lib/num/db';
import { fmt, fmtR, minus } from '@lib/num/format';
import { type LogAxis, logAxis } from '@lib/plot/log-axis';
import { logGridSvg } from '@lib/plot/log-grid';
import { DV, SW } from '@lib/ui/scope';

/** 図の高さ（6 div） */
export const RESP_H = 6 * DV;
/** 縦軸の 1 div あたり [dB] */
const DB_DIV = 10;

export interface ResponseSpec {
  /** 横軸の両端の周波数 [Hz] */
  f0: number;
  f1: number;
  /** 縦軸の上端 [dB]: CH1 アドミタンス（dB re 1 s/kg）、CH2 音圧（dB re 1 Pa/N） */
  y1Top: number;
  y2Top: number;
  /** 曲線を折れ線にする区間の数 */
  n: number;
  /** 横軸に数字を出す周波数 [Hz] */
  ticks: readonly number[];
  /** 曲線の大きさ → dB（省くと ampDb）。カーソルの読み（read）には使わない */
  curveDb?: (mag: number) => number;
}

/** 周波数 f [Hz] での大きさ（アドミタンス [s/kg] か、音圧 ÷ 力 [Pa/N]） */
export type Mag = (f: number) => number;

export interface ResponseCurves {
  /** CH1・CH2 の曲線（path の d） */
  y: string;
  p: string;
  /** 部分音のマーク（下端） */
  partials: string;
  /** 軸の数字 */
  axes: string;
}

export class ResponsePlot {
  private readonly ax: LogAxis;

  constructor(private readonly s: ResponseSpec) {
    this.ax = logAxis(s.f0, s.f1, SW);
  }

  /** 周波数 [Hz] → 横位置 */
  x(f: number): number {
    return this.ax.x(f);
  }

  /** 横位置 → 周波数 [Hz] */
  f(x: number): number {
    return this.ax.f(x);
  }

  /** 目盛り（ビルド時に使う） */
  grid(): string {
    return logGridSvg(this.s.f0, this.s.f1, RESP_H, this.ax.x);
  }

  /** 縦位置（図の上下に少しはみ出すところで止める） */
  private yDb(db: number, top: number): number {
    return Math.max(-6, Math.min(RESP_H + 6, ((top - db) / DB_DIV) * DV));
  }

  /** CH1 の大きさ y と CH2 の大きさ p の周波数特性。fs はマークを付ける部分音の周波数 */
  plot(y: Mag, p: Mag, fs: readonly number[]): ResponseCurves {
    const { f0, f1, y1Top, y2Top, n, ticks, curveDb = ampDb } = this.s;
    let dy = '',
      dp = '';
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * SW,
        f = this.f(x),
        ya = y(f),
        pa = p(f);
      dy += `${i ? 'L' : 'M'}${x.toFixed(1)} ${this.yDb(curveDb(ya), y1Top).toFixed(1)}`;
      dp += `${i ? 'L' : 'M'}${x.toFixed(1)} ${this.yDb(curveDb(pa), y2Top).toFixed(1)}`;
    }
    let partials = '';
    for (const f of fs) if (f > f0 && f < f1) partials += `M${this.x(f).toFixed(1)} ${RESP_H}v-7`;
    let axes = '';
    for (const f of ticks)
      axes += `<text x="${this.x(f).toFixed(1)}" y="${RESP_H + 17}" text-anchor="middle">${fmt(f, 'Hz', 3).replace(' ', '')}</text>`;
    for (let j = 0; j <= 6; j += 2) {
      axes += `<text x="-8" y="${j * DV + 4}" text-anchor="end">${minus(String(y1Top - j * DB_DIV))}</text>`;
      axes += `<text class="r2" x="${SW + 8}" y="${j * DV + 4}">${minus(String(y2Top - j * DB_DIV))}</text>`;
    }
    return { y: dy, p: dp, partials: `<path class="mkp" d="${partials}"/>`, axes };
  }

  /** 横位置 x のカーソルの縦線（path の d）と、その周波数での CH1・CH2 の読み */
  read(x: number, y: Mag, p: Mag): { d: string; text: string } {
    const f = this.f(x);
    return {
      d: `M${x.toFixed(1)} 0V${RESP_H}`,
      text: `f ${fmtR(f, 'Hz', 4)}   CH1 ${minus(ampDb(y(f)).toFixed(1))} dB   CH2 ${minus(ampDb(p(f)).toFixed(1))} dB`,
    };
  }
}
