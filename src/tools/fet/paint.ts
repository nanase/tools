/** 断面の図の塗り・電極・名前 */
import { electron, type G, hole, text } from '@lib/circuit/carrier';
import type { Pol } from './mos';

/** 半導体の塗り（上・下）と、名前の文字の色。色はテーマで変えない */
export const FILL = { n: ['#1a4c69', '#123850'], p: ['#573520', '#40271a'] } as const,
  INK = { n: '#a6e0f5', p: '#ffc39a' } as const,
  /** 空乏層・何もない所・酸化膜 */
  DARK = '#05080ae0',
  SPACE = '#0b1016',
  OXIDE = '#d9d3bd';
/** 主に電流を運ぶ粒（n チャネルは電子）と、もう一方の粒 */
export const carriers = (ch: Pol) => (ch === 'n' ? ([electron, hole] as const) : ([hole, electron] as const));
/** 半導体の塗り。y0 から y1 へ暗くなる */
export function shade(g: G, b: Pol, y0: number, y1: number): CanvasGradient {
  const q = g.createLinearGradient(0, y0, 0, y1);
  q.addColorStop(0, FILL[b][0]);
  q.addColorStop(1, FILL[b][1]);
  return q;
}
/** 背景の付いた名前。an は x が左端・中央・右端のどこか */
export function plate(
  g: G,
  s: string,
  x: number,
  y: number,
  px: number,
  color: string,
  an: 'l' | 'c' | 'r' = 'l',
): void {
  g.font = `700 ${px}px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
  const w = g.measureText(s).width + px * 0.9,
    h = px + 9,
    left = an === 'r' ? x - w : an === 'c' ? x - w / 2 : x;
  g.fillStyle = '#0a0e11ee';
  g.beginPath();
  g.roundRect(left, y, w, h, 5);
  g.fill();
  text(g, s, left + w / 2, y + h / 2 + 0.5, { px, weight: 700, color });
}
/** 名前から指す所までの引き出し線 */
export function lead(g: G, x0: number, y0: number, x1: number, y1: number): void {
  g.strokeStyle = g.fillStyle = '#eef3f6';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.beginPath();
  g.arc(x1, y1, 2.6, 0, 7);
  g.fill();
}
/** 金属の電極と、その名前 */
export function metal(
  g: G,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  px: number,
  ty = y + h / 2,
): void {
  const q = g.createLinearGradient(0, y, 0, y + h);
  q.addColorStop(0, '#e3d6b0');
  q.addColorStop(1, '#b19a5c');
  g.fillStyle = q;
  g.beginPath();
  g.roundRect(x, y, w, h, 4);
  g.fill();
  if (name) text(g, name, x + w / 2, ty + 0.5, { px, weight: 700, color: '#221b08' });
}
/** ゲートの電極に集まった電荷 */
export function charge(g: G, x: number, y: number, r: number, plus: boolean): void {
  g.fillStyle = plus ? '#c8321b' : '#1c5f86';
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.fillStyle = '#fff';
  g.fillRect(x - r * 0.6, y - r * 0.16, r * 1.2, r * 0.32);
  if (plus) g.fillRect(x - r * 0.16, y - r * 0.6, r * 0.32, r * 1.2);
}
