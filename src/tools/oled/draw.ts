/** 図に重ねる線・文字・光の粒 */
import type { P2 } from './pixel';

export type G = CanvasRenderingContext2D;
/** 電子と正孔の色。LED のページと同じ組 */
export const EL = '#62d0ea';
export const HO = '#ffb36b';

/** 線形の色を CSS の色にする */
export const css = (c: readonly number[], a = 1): string =>
  `rgb(${c.map((v) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2))).join(' ')} / ${a})`;

let sans = '';
export function text(
  g: G,
  s: string,
  x: number,
  y: number,
  size = 12.5,
  align: CanvasTextAlign = 'center',
  color = '#e6e8e4',
): void {
  sans ||= getComputedStyle(document.body).fontFamily;
  g.font = `600 ${size}px ${sans}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(8 11 15/.86)';
  g.lineWidth = 4;
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
}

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
export function line(g: G, p: readonly P2[], color: string, width: number, dash: readonly number[] = []): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.setLineDash([...dash]);
  g.beginPath();
  for (const q of p) g.lineTo(...q);
  g.stroke();
  g.setLineDash([]);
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

/** 長さ [mm] を読みやすい単位で書く */
export function lengthOf(mm: number): string {
  const [k, u] =
    mm >= 1000 ? [1e-3, 'm'] : mm >= 10 ? [0.1, 'cm'] : mm >= 1 ? [1, 'mm'] : mm >= 1e-3 ? [1e3, 'µm'] : [1e6, 'nm'];
  return `${Number((mm * k).toPrecision(2))} ${u}`;
}
/** max [px] 以内に収まる、切りのよい長さ [mm]。mm は 1 px の長さ */
export function roundLength(mm: number, max: number): number {
  const L = mm * max;
  const e = 10 ** Math.floor(Math.log10(L));
  return [5, 2].map((k) => k * e).find((v) => v <= L) ?? e;
}
/** 左下の長さの目盛り。mm は 1 px の長さ */
export function bar(g: G, mm: number, x: number, y: number, max = 120): void {
  const v = roundLength(mm, max);
  const px = v / mm;
  const p: P2[] = [
    [x, y - 6],
    [x, y],
    [x + px, y],
    [x + px, y - 6],
  ];
  g.lineJoin = 'miter';
  line(g, p, 'rgb(8 11 15/.8)', 4.5);
  line(g, p, '#fff', 1.8);
  text(g, lengthOf(v), x + px / 2, y - 13);
}
