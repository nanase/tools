/** 光の道すじを canvas に描く部品。色は、そこまでに残った光の色 */
import type { Pt } from './path';
import { hue, lum, toRgb } from './spectrum';

/** 画面の位置を付けた道すじの点。遠いほうから近いほうへ並ぶ */
export type Mark = Pick<Pt, 'T' | 's' | 'k'> & { X: number; Y: number };

/** 道すじのまわりへ散らばる光。r0・r1 はぼかしの半径 [px] */
export function drawGlow(g: CanvasRenderingContext2D, ps: readonly Mark[], r0: number, r1: number): void {
  const top = Math.max(...ps.map((p) => p.k), 1e-12);
  if (!ps.length) return;
  /* 短い道すじでは、ぼかしが重なって白く飛ばないように薄める */
  const end = ps[ps.length - 1],
    thin = Math.min(1, Math.max(0.3, Math.hypot(ps[0].X - end.X, ps[0].Y - end.Y) / (6 * r1)));
  for (let i = 0; i < ps.length; i += 2) {
    const p = ps[i],
      f = Math.sqrt(p.k / top);
    if (f < 0.04) continue;
    const r = r0 + (r1 - r0) * f,
      c = hue(p.s).slice(4, -1),
      gr = g.createRadialGradient(p.X, p.Y, 0, p.X, p.Y, r);
    gr.addColorStop(0, `rgb(${c} / ${0.34 * f * thin})`);
    gr.addColorStop(1, `rgb(${c} / 0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(p.X, p.Y, r, 0, 7);
    g.fill();
  }
}
/** まっすぐ進む光 */
export function drawBeam(g: CanvasRenderingContext2D, ps: readonly Mark[], width: number, alpha = 1): void {
  g.save();
  g.lineCap = 'round';
  g.lineWidth = width;
  g.globalAlpha = alpha;
  for (let i = 1; i < ps.length; i++) {
    const [a, b] = [ps[i - 1], ps[i]];
    g.strokeStyle = hue(b.T, Math.max(0.3, lum(toRgb(b.T)) ** 0.18));
    g.beginPath();
    g.moveTo(a.X, a.Y);
    g.lineTo(b.X, b.Y);
    g.stroke();
  }
  g.restore();
}
/** 道すじを進む光の粒。t は秒 */
export function drawDots(g: CanvasRenderingContext2D, ps: readonly Mark[], t: number, r: number): void {
  if (ps.length < 5) return;
  for (let j = 0; j < 3; j++) {
    const p = ps[Math.floor(((t * 0.16 + j / 3) % 1) * (ps.length - 1))];
    g.fillStyle = hue(p.T);
    g.beginPath();
    g.arc(p.X, p.Y, r, 0, 7);
    g.fill();
  }
}

export interface LabelOpt {
  align?: CanvasTextAlign;
  color?: string;
  size?: number;
  weight?: number;
}
/** 縁取りした文字。暗い図の上で読めるようにする */
export function drawLabel(g: CanvasRenderingContext2D, text: string, x: number, y: number, o: LabelOpt = {}): void {
  g.font = `${o.weight ?? 500} ${o.size ?? 12}px ${getComputedStyle(document.body).fontFamily}`;
  g.textAlign = o.align ?? 'left';
  g.lineWidth = 3.5;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(8 9 10 / .85)';
  g.strokeText(text, x, y);
  g.fillStyle = o.color ?? '#e6e8e4';
  g.fillText(text, x, y);
}
/** 立つ場所のマーク。惑星の図と断面図で同じ形にする */
export function drawSpot(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#08090a';
  g.stroke();
}
