/** 図に重ねる面・光・電子と正孔。線・文字・長さの目盛りは lib/gfx/figure-marks.ts にある */
import type { P2 } from './pixel';

export type G = CanvasRenderingContext2D;
/** 電子と正孔の色。LED のページと同じ組 */
export const EL = '#62d0ea';
export const HO = '#ffb36b';

/** 線形の色を CSS の色にする */
export const css = (c: readonly number[], a = 1): string =>
  `rgb(${c.map((v) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2))).join(' ')} / ${a})`;

/** 多角形を塗る。line を渡すと縁も描く */
export function fill(g: G, p: readonly P2[], c: string | CanvasGradient, line?: string, width = 1.2): void {
  if (p.length < 3) return;
  g.beginPath();
  for (const q of p) g.lineTo(...q);
  g.closePath();
  g.fillStyle = c;
  g.fill();
  if (!line) return;
  g.strokeStyle = line;
  g.lineWidth = width;
  g.stroke();
}

/** ぼやけた光 */
export function glow(g: G, x: number, y: number, r: number, c: readonly number[], a: number): void {
  if (a < 0.004 || r < 0.5) return;
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, css(c, 1));
  q.addColorStop(0.25, css(c, 0.4));
  q.addColorStop(0.6, css(c, 0.09));
  q.addColorStop(1, css(c, 0));
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= Math.min(1, a);
  g.fillStyle = q;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.restore();
}

/** 電子（q = −1）か正孔（1）の粒。電子は玉、正孔は中の抜けた輪 */
export function ball(g: G, x: number, y: number, r: number, q: 1 | -1, a = 1): void {
  g.save();
  g.globalAlpha *= a;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  if (q < 0) {
    const k = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    k.addColorStop(0, '#d9f7ff');
    k.addColorStop(0.45, EL);
    k.addColorStop(1, '#1f86a4');
    g.fillStyle = k;
    g.fill();
  } else {
    g.fillStyle = 'rgb(38 22 8/.78)';
    g.fill();
    g.lineWidth = Math.max(1.4, r * 0.28);
    g.strokeStyle = HO;
    g.stroke();
  }
  if (r > 4.2) {
    const k = r * 0.48;
    g.strokeStyle = q < 0 ? '#06303d' : HO;
    g.lineWidth = Math.max(1.3, r * 0.24);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x - k, y);
    g.lineTo(x + k, y);
    if (q > 0) {
      g.moveTo(x, y - k);
      g.lineTo(x, y + k);
    }
    g.stroke();
  }
  g.restore();
}
/** 励起子を囲む破線の輪 */
export function ring(g: G, x: number, y: number, r: number): void {
  g.strokeStyle = '#fff';
  g.lineWidth = 1.6;
  g.setLineDash([3, 3]);
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.stroke();
  g.setLineDash([]);
}

/** 飛んでいく光の粒。(ux, uy) は進む向き、len は尾の長さ */
export function photon(
  g: G,
  x: number,
  y: number,
  ux: number,
  uy: number,
  len: number,
  c: readonly number[],
  a: number,
  k = 1,
): void {
  if (a <= 0) return;
  const [x0, y0] = [x - ux * len, y - uy * len];
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= a;
  g.lineCap = 'round';
  const q = g.createLinearGradient(x0, y0, x, y);
  q.addColorStop(0, css(c, 0));
  q.addColorStop(1, css(c, 1));
  g.strokeStyle = q;
  g.lineWidth = 3 * k;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x, y);
  g.stroke();
  g.restore();
  glow(g, x, y, 15 * k, c, a);
  g.save();
  g.globalAlpha *= a;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y, 2.1 * k, 0, 7);
  g.fill();
  g.restore();
}
