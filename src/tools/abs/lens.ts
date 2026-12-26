/** 前輪の下の半分を大きく見せる図 */
import { surface } from '@lib/gfx/wave-canvas';
import { cssVars } from '@lib/ui/theme';
import { BOLD, text } from './plots';
import type { Road, RoadId } from './road';

export interface LensState {
  /** 車輪の回った角・車が進んだ距離 [m] */
  ang: number;
  x: number;
  slip: number;
  mu: number;
  peak: number;
  col: string;
  road: Road;
}
const TONES: Readonly<Record<RoadId, readonly [string, string]>> = {
  dry: ['#7d8388', '#5f656a'],
  wet: ['#5d676e', '#424b52'],
  gravel: ['#b3aa99', '#8d8474'],
  snow: ['#eef3f7', '#c3ced8'],
  ice: ['#bfd6e3', '#8fb2c6'],
};
/** 車輪の下の半分を拡大した図。カメラは車と一緒に進むので、路面が後ろへ流れる */
export function lens(cv: HTMLCanvasElement, o: LensState): void {
  const q = surface(cv);
  if (!q) return;
  const { g, w, h } = q,
    v = cssVars(cv),
    r = h * 0.98,
    gy = h - 24,
    cx = w * 0.5,
    cy = gy - r,
    k = r / 0.31,
    [c1, c2] = TONES[o.road.id];
  g.clearRect(0, 0, w, h);
  g.fillStyle = v('--ab-lens');
  g.fillRect(0, 0, w, h);
  g.fillStyle = c1;
  g.fillRect(0, gy, w, h - gy);
  /* 路面の粒 */
  g.fillStyle = c2;
  const pitch = 17,
    off = ((o.x * k) % (pitch * 64)) + pitch * 64;
  for (let i = 0; i < 64; i++) {
    const px = (((i * pitch - off) % (pitch * 64)) + pitch * 64) % (pitch * 64);
    if (px > w + 20) continue;
    const a = (i * 7919) % 13,
      b = (i * 104729) % 7;
    g.beginPath();
    g.ellipse(px, gy + 5 + a, 3 + b * 0.5, 1.6 + b * 0.2, 0, 0, 7);
    g.fill();
  }
  g.strokeStyle = c2;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, gy);
  g.lineTo(w, gy);
  g.stroke();
  /* タイヤ・ホイール・ディスク */
  const ring = (rad: number, c: string): void => {
    g.beginPath();
    g.arc(cx, cy, rad, 0, 7);
    g.fillStyle = c;
    g.fill();
  };
  ring(r, '#1d2225');
  g.save();
  g.translate(cx, cy);
  g.rotate(-o.ang);
  g.strokeStyle = '#4c555b';
  g.lineWidth = 2.4;
  const N = 44;
  g.beginPath();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    g.moveTo(Math.cos(a) * r * 0.945, Math.sin(a) * r * 0.945);
    g.lineTo(Math.cos(a + 0.03) * r, Math.sin(a + 0.03) * r);
  }
  g.stroke();
  g.restore();
  ring(r * 0.8, '#2c3338');
  ring(r * 0.71, '#aab3b9');
  ring(r * 0.665, '#39424a');
  g.save();
  g.translate(cx, cy);
  g.rotate(-o.ang);
  for (let i = 0; i < 10; i++) {
    g.rotate(Math.PI / 5);
    g.fillStyle = i === 0 ? '#f3c53a' : '#c4ccd1';
    g.beginPath();
    g.moveTo(-r * 0.045, 0);
    g.lineTo(-r * 0.065, r * 0.7);
    g.lineTo(r * 0.065, r * 0.7);
    g.lineTo(r * 0.045, 0);
    g.fill();
  }
  g.restore();
  /* 路面に擦れている所: 滑るほど長く、赤く */
  const hot = Math.min(1, o.slip * 1.6);
  if (o.slip > 0.02) {
    const L = 14 + 60 * o.slip;
    g.save();
    g.globalAlpha = 0.25 + 0.6 * hot;
    g.strokeStyle = o.slip > 0.4 ? v('--ab-bad') : v('--ab-good');
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    const ph = (o.x * k * 0.2) % 14;
    for (let i = 0; i < 3 + Math.round(4 * hot); i++) {
      const y = gy - 3 - i * 3.6,
        x0 = cx - 22 - i * 5 - ((ph + i * 5) % 14);
      g.moveTo(x0, y);
      g.lineTo(x0 - L * (1 - i * 0.12), y);
    }
    g.stroke();
    g.restore();
  }
  /* 路面が車輪を引き止める力 */
  const len = (o.mu / Math.max(0.15, o.peak)) * w * 0.3;
  if (len > 4) {
    const y = gy + 12,
      x0 = cx + 6,
      x1 = x0 - len;
    for (const [lw, c] of [
      [9, v('--surface')],
      [5, o.col],
    ] as const) {
      g.strokeStyle = g.fillStyle = c;
      g.lineWidth = lw;
      g.lineCap = 'butt';
      g.lineJoin = 'miter';
      g.beginPath();
      g.moveTo(x0, y);
      g.lineTo(x1, y);
      g.stroke();
      const z = lw === 9 ? 10.5 : 8;
      g.beginPath();
      g.moveTo(x1 - z * 1.35 - (lw === 9 ? 1.5 : 0), y);
      g.lineTo(x1 + 1, y - z);
      g.lineTo(x1 + 1, y + z);
      g.fill();
    }
    text(g, '摩擦', x0 + 8, y + 4.5, o.road.id === 'dry' || o.road.id === 'wet' ? '#fff' : '#1a2125', BOLD);
  }
}
