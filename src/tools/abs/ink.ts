/** 「ブレーキの中」の図の部品: 液の色・金属の塗り・配管・弁・文字 */
import { clamp } from '@lib/num/clamp';
import type { Phase } from './wheel';

export interface Ink {
  ink: string;
  ink2: string;
  bg: string;
  line: string;
  dark: boolean;
  /** 見ている車の色 */
  col: string;
  good: string;
  bad: string;
  /** 文字と線のふち取り */
  halo: string;
}
/** 圧力を上げる・保つ・下げる の色 */
export const PHASE: Readonly<Record<Phase, string>> = { up: '#c94f1d', hold: '#6b767d', down: '#2372a8' };
export const SANS = 'system-ui,"Hiragino Sans","Noto Sans JP",sans-serif';
export const MONO = '"Fira Mono",monospace';
export type G = CanvasRenderingContext2D;
export type P = readonly [number, number];
export const TAU = Math.PI * 2;
const RAMP = [
  [0, 74, 138, 190],
  [0.3, 138, 186, 206],
  [0.46, 246, 212, 98],
  [0.76, 234, 126, 38],
  [1, 206, 52, 40],
] as const;
/** 圧力 0〜1 の液の色 */
export const heat = (p: number): string => {
  const k = clamp(p, 0, 1);
  let i = 0;
  while (i + 2 < RAMP.length && k > RAMP[i + 1][0]) i++;
  const a = RAMP[i],
    b = RAMP[i + 1],
    f = (k - a[0]) / (b[0] - a[0]);
  return `rgb(${[1, 2, 3].map((n) => Math.round(a[n] + (b[n] - a[n]) * f)).join(' ')})`;
};
export function metal(g: G, x0: number, y0: number, x1: number, y1: number, k = 1): CanvasGradient {
  const m = g.createLinearGradient(x0, y0, x1, y1),
    c = (v: number): string => `rgb(${Math.round(v * k)} ${Math.round((v + 5) * k)} ${Math.round((v + 9) * k)})`;
  m.addColorStop(0, c(120));
  m.addColorStop(0.18, c(205));
  m.addColorStop(0.36, c(236));
  m.addColorStop(0.6, c(176));
  m.addColorStop(1, c(104));
  return m;
}
export const box = (
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  line = '#4c565d',
  lw = 1.2,
): void => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  if (lw) {
    g.strokeStyle = line;
    g.lineWidth = lw;
    g.stroke();
  }
};
export const trace = (g: G, ps: readonly P[], r = 12): void => {
  g.beginPath();
  g.moveTo(...ps[0]);
  for (let i = 1; i + 1 < ps.length; i++) g.arcTo(...ps[i], ...ps[i + 1], r);
  g.lineTo(...ps[ps.length - 1]);
};
export const along = (ps: readonly P[], d: number): { x: number; y: number; a: number } | null => {
  let l = d;
  for (let i = 0; i + 1 < ps.length; i++) {
    const [x0, y0] = ps[i],
      [x1, y1] = ps[i + 1],
      n = Math.hypot(x1 - x0, y1 - y0);
    if (l <= n) return { x: x0 + ((x1 - x0) * l) / n, y: y0 + ((y1 - y0) * l) / n, a: Math.atan2(y1 - y0, x1 - x0) };
    l -= n;
  }
  return null;
};
export const len = (ps: readonly P[]): number =>
  ps.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - ps[i - 1][0], p[1] - ps[i - 1][1]) : 0), 0);
/** 液の通り道。flow は矢印の位置 [px] で、負の向きにも流せる。流れていなければ null */
export function pipe(g: G, ps: readonly P[], col: string, flow: number | null, w = 11, outer = false): void {
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  const line = (c: string, l: number): void => {
    trace(g, ps, 10);
    g.strokeStyle = c;
    g.lineWidth = l;
    g.stroke();
  };
  if (outer) {
    line('#454f56', w + 7);
    line('#b9c2c6', w + 4.8);
  }
  line('#3f484e', w + 2);
  line(col, w);
  if (flow === null) return;
  const L = len(ps);
  g.fillStyle = '#fff';
  g.strokeStyle = 'rgb(30 20 10 / .55)';
  g.lineWidth = 1.6;
  for (let d = ((flow % 30) + 30) % 30; d < L - 5; d += 30) {
    const q = along(ps, d);
    if (!q || d < 6) continue;
    g.save();
    g.translate(q.x, q.y);
    g.rotate(q.a);
    g.beginPath();
    g.moveTo(6, 0);
    g.lineTo(-4, -4.8);
    g.lineTo(-1.5, 0);
    g.lineTo(-4, 4.8);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
  }
}
/** 逆向きの通り道 */
export const back = (ps: readonly P[]): P[] => [...ps].reverse();
export function label(
  g: G,
  s: string,
  x: number,
  y: number,
  c: string,
  al: CanvasTextAlign = 'left',
  size = 13,
  bold = true,
  halo?: string,
): void {
  g.font = `${bold ? 700 : 500} ${size}px ${SANS}`;
  g.textAlign = al;
  if (halo) {
    g.strokeStyle = halo;
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.strokeText(s, x, y);
  }
  g.fillStyle = c;
  g.fillText(s, x, y);
}
/** 電磁弁。y は弁の座の高さ、open は 0〜1、on は通電 */
export function valve(g: G, x: number, y: number, open: number, on: boolean): void {
  const lift = -open * 11;
  /* 鉄心の通る穴と、コイル */
  box(g, x - 25, y - 86, 50, 50, 5, '#39434a', '#2b3338');
  for (const s of [-1, 1]) {
    const m = g.createLinearGradient(x + s * 9, 0, x + s * 24, 0);
    m.addColorStop(0, on ? '#fff07a' : '#a86a35');
    m.addColorStop(1, on ? '#f2cf1d' : '#7c4a22');
    box(g, s < 0 ? x - 23 : x + 9, y - 82, 14, 42, 2, m, '#4c2f18', 1);
    g.strokeStyle = on ? '#8a6d00' : '#5e3a1d';
    g.lineWidth = 0.9;
    g.beginPath();
    for (let k = 0; k < 7; k++) {
      g.moveTo(x + s * 9, y - 77 + k * 5.6);
      g.lineTo(x + s * 23, y - 74 + k * 5.6);
    }
    g.stroke();
  }
  if (on) {
    g.save();
    g.shadowColor = '#ffe03a';
    g.shadowBlur = 16;
    g.strokeStyle = '#ffe03a';
    g.lineWidth = 2;
    g.strokeRect(x - 25, y - 86, 50, 50);
    g.restore();
  }
  box(g, x - 7, y - 84 + lift * 0.9 + 6, 14, 48, 2, metal(g, x - 7, 0, x + 7, 0), '#3a4349', 1);
  box(g, x - 2.5, y - 34 + lift, 5, 26, 0, metal(g, x - 3, 0, x + 3, 0), '#3a4349', 0.8);
  /* 弁の座と球 */
  g.fillStyle = '#5a646a';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(x + s * 11, y + 1);
    g.lineTo(x + s * 4.5, y + 7);
    g.lineTo(x + s * 4.5, y + 12);
    g.lineTo(x + s * 11, y + 12);
    g.fill();
  }
  const b = g.createRadialGradient(x - 2, y - 4 + lift, 1, x, y - 2 + lift, 8);
  b.addColorStop(0, '#fff');
  b.addColorStop(1, '#6d7880');
  g.beginPath();
  g.arc(x, y - 1 + lift, 7, 0, TAU);
  g.fillStyle = b;
  g.fill();
  g.strokeStyle = '#3a4349';
  g.lineWidth = 1;
  g.stroke();
}
