/** 図の部品: 文字・札・衛星・受信機・時計・夜空 */
import { cssVars } from '@lib/ui/theme';

export type G = CanvasRenderingContext2D;
/** 配色で変わる色と書体 */
export interface Ink {
  dark: boolean;
  ink: string;
  sub: string;
  surface: string;
  /** 注目する 1 マスと、求めた時間 */
  key: string;
  /** 2 つの並びが一致した所 */
  ok: string;
  sans: string;
  mono: string;
}
export function readInk(): Ink {
  const v = cssVars();
  return {
    dark: v('--gps-dark') === '1',
    ink: v('--ink'),
    sub: v('--ink-2'),
    surface: v('--surface'),
    key: v('--gps-key'),
    ok: v('--gps-ok'),
    sans: v('--sans'),
    mono: v('--mono'),
  };
}

/** 空の図の中の、配色によらない色 */
export const NIGHT = {
  paper: '#f4f5f1',
  ink: '#15191c',
  edge: '#8b959c',
  key: '#ff9a4a',
  keyEdge: '#a84400',
  note: '#fff4e6',
  noteInk: '#8a3a00',
  ok: '#0b8f6a',
  label: '#b9c9d9',
} as const;

export function text(
  g: G,
  s: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'left',
): void {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y);
}
export function box(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke = '',
  width = 1.5,
): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  if (!stroke) return;
  g.strokeStyle = stroke;
  g.lineWidth = width;
  g.stroke();
}
/** 文字の幅に合わせた札。x が中心で、lo〜hi からはみ出さないようにずらす */
export function tag(
  g: G,
  s: string,
  x: number,
  y: number,
  font: string,
  o: { fill: string; ink: string; stroke?: string; lo: number; hi: number; pad?: number; h?: number },
): void {
  g.font = font;
  const half = g.measureText(s).width / 2 + (o.pad ?? 8),
    h = o.h ?? 22,
    at = Math.max(o.lo + half, Math.min(o.hi - half, x));
  box(g, at - half, y - h / 2, 2 * half, h, 6, o.fill, o.stroke, 2);
  text(g, s, at, y + 1, font, o.ink, 'center');
}

/** 太陽電池の板とアンテナのある衛星。k = 1 で幅 76 px */
export function satellite(g: G, x: number, y: number, k = 1): void {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.lineWidth = 1.4;
  g.strokeStyle = '#dfe6ec';
  for (const left of [-38, 14]) {
    g.fillStyle = '#2f5f9e';
    g.fillRect(left, -10, 24, 20);
    g.strokeRect(left, -10, 24, 20);
    g.beginPath();
    for (const dx of [8, 16]) {
      g.moveTo(left + dx, -10);
      g.lineTo(left + dx, 10);
    }
    g.moveTo(left, 0);
    g.lineTo(left + 24, 0);
    g.stroke();
  }
  g.strokeStyle = '#6b5a2a';
  g.fillStyle = '#c9ced3';
  g.fillRect(-15, -2.5, 30, 5);
  g.fillStyle = '#e7c66a';
  g.fillRect(-10, -13, 20, 26);
  g.strokeRect(-10, -13, 20, 26);
  g.fillStyle = NIGHT.paper;
  g.strokeStyle = '#555';
  g.beginPath();
  g.moveTo(-4, 13);
  g.lineTo(-8, 21);
  g.lineTo(8, 21);
  g.lineTo(4, 13);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}
/** 受信機。手に持つ端末の形 */
export function receiver(g: G, x: number, y: number, k = 1): void {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  box(g, -13, -23, 26, 46, 5, '#20262b', '#aeb6bc', 1.6);
  g.fillStyle = '#dfeaf2';
  g.fillRect(-9.5, -17, 19, 32);
  g.fillStyle = '#d85a00';
  g.beginPath();
  g.arc(0, -4, 5.4, Math.PI, 0);
  g.lineTo(0, 8);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(0, -4, 2.1, 0, 2 * Math.PI);
  g.fill();
  g.restore();
}
/** 1 周が 0.1 秒の文字盤。since [ms] から今までを塗る（null なら塗らない） */
export function dial(g: G, x: number, y: number, r: number, ms: number, since: number | null): void {
  const angle = (v: number): number => (v / 100) * 2 * Math.PI - Math.PI / 2,
    now = angle(((ms % 100) + 100) % 100),
    hand = (a: number, from: number, to: number): void => {
      g.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from);
      g.lineTo(x + Math.cos(a) * to, y + Math.sin(a) * to);
    };
  g.strokeStyle = NIGHT.ink;
  g.fillStyle = NIGHT.paper;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  g.fill();
  g.stroke();
  if (since !== null && ms > since) {
    g.globalAlpha = 0.55;
    g.fillStyle = '#e06a10';
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r - 2, angle(since), now);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }
  g.lineWidth = 1.2;
  g.beginPath();
  for (let i = 0; i < 10; i++) hand(angle(i * 10), r - 5, r - 2);
  g.stroke();
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  hand(now, 0, r - 6);
  g.stroke();
  g.lineCap = 'butt';
}

/** 星の位置。0〜1 の横と縦、明るさ */
const STARS = Array.from({ length: 60 }, (_, i) => {
  const frac = (v: number): number => v - Math.floor(v);
  return [
    frac(Math.sin(i * 91.7) * 43758.5),
    frac(Math.sin(i * 47.3) * 24634.6),
    0.12 + 0.3 * Math.abs(Math.sin(i)),
  ] as const;
});
/** 夜空と、高さ ground の地面 */
export function night(g: G, w: number, h: number, ground: number): void {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#070b14');
  sky.addColorStop(1, '#17314d');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  for (const [x, y, a] of STARS) {
    g.fillStyle = `rgb(255 255 255 / ${a})`;
    g.fillRect(x * w, y * (h - ground), 1.3, 1.3);
  }
  g.fillStyle = '#4c6b45';
  g.beginPath();
  g.moveTo(0, h);
  g.lineTo(0, h - ground + 12);
  g.quadraticCurveTo(w / 2, h - ground - 12, w, h - ground + 12);
  g.lineTo(w, h);
  g.fill();
}
