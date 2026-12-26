/** 電流計と電圧計の面 */
import type { Rect, Spots } from './plan';
import { type G, text } from './world';

export interface Reading {
  i: number;
  v: number;
  e: number;
  charge: boolean;
  /** 起電力と電圧の差を生むもの */
  why: string;
  /** 測る電流が流れていない（1 回ずつ運ぶ間） */
  idle: boolean;
}
export const V_COLOR = '#2f6f92';
export const DROP_COLOR = '#d8402e';
const INK = '#12181b';
const SOFT = '#4a5257';
/** 目盛りの上の端 [V] */
export const topOf = (e: number): number => (e > 3 ? 5 : e > 1.7 ? 3 : 2);
/** 電流。0.1 A に満たないときは mA で出す */
export const amps = (i: number): string =>
  i > 0 && i < 0.0995 ? `${Math.round(i * 1000)} mA` : `${Math.abs(i).toFixed(2)} A`;

function plate(g: G, [x, y, w, h]: Rect): void {
  g.fillStyle = '#2a3034';
  g.beginPath();
  g.roundRect(x, y, w, h, 7);
  g.fill();
  const f = g.createLinearGradient(0, y, 0, y + h);
  f.addColorStop(0, '#f1f0e8');
  f.addColorStop(1, '#dcdbd1');
  g.fillStyle = f;
  g.beginPath();
  g.roundRect(x + 5, y + 5, w - 10, h - 10, 4);
  g.fill();
}
function ammeter(g: G, [x, y, w, h]: Rect, r: Reading, wide: boolean): void {
  plate(g, [x, y, w, h]);
  const arrow = r.idle || r.i < 0.0005 ? '' : r.charge ? ' →' : ' ←';
  text(g, `電流${arrow}`, x + 12, y + 17, { px: wide ? 12.5 : 14, color: SOFT, align: 'left' });
  const big = { px: 23, color: INK, align: 'right', weight: 700, mono: true } as const;
  text(g, r.idle ? '—' : amps(r.i), x + w - 12, y + h - 20, big);
}
function voltmeter(g: G, [x, y, w, h]: Rect, r: Reading, wide: boolean): void {
  plate(g, [x, y, w, h]);
  const px = wide ? 12.5 : 15;
  const low = y + h - (wide ? 16 : 19);
  const big = { px: wide ? 27 : 30, color: INK, align: 'right', weight: 700, mono: true } as const;
  text(g, '電圧', x + 14, y + 21, { px, color: SOFT, align: 'left' });
  text(g, r.idle ? '—' : `${r.v.toFixed(2)} V`, x + w - 14, y + 23, big);
  text(g, `起電力 ${r.e.toFixed(2)} V`, x + 14, low, { px, color: INK, align: 'left' });
  if (r.idle) return;
  const max = topOf(Math.max(r.e, r.v));
  const [bx, bw, by, bh] = [x + 14, w - 28, y + h * 0.5, wide ? 11 : 13];
  const at = (v: number): number => (bw * v) / max;
  const low2 = Math.min(r.v, r.e);
  g.fillStyle = '#b9bab2';
  g.fillRect(bx, by, bw, bh);
  g.fillStyle = V_COLOR;
  g.fillRect(bx, by, at(low2), bh);
  g.fillStyle = DROP_COLOR;
  g.fillRect(bx + at(low2), by, at(Math.abs(r.e - r.v)), bh);
  g.fillStyle = '#f1f0e8';
  for (let k = 0.5; k < max; k += 0.5)
    if (max < 4 || k % 1 === 0) g.fillRect(bx + at(k) - 0.5, by, 1, bh * (k % 1 ? 0.4 : 0.7));
  g.fillStyle = INK;
  g.fillRect(bx + at(r.e) - 1, by - 3, 2, bh + 6);
  /* 画面に出ている 2 つの数字の差と合わせる */
  const gap = Math.round(r.v * 100) - Math.round(r.e * 100);
  if (!gap) return;
  const s = `${r.why}で ${gap < 0 ? '−' : '+'}${(Math.abs(gap) / 100).toFixed(2)} V`;
  text(g, s, x + w - 14, low, { px, color: '#b92b1b', align: 'right', weight: 700 });
}
export function drawMeters(g: G, at: Spots, r: Reading, wide: boolean): void {
  ammeter(g, at.amp, r, wide);
  voltmeter(g, at.volt, r, wide);
}
