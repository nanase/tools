/** 図の全体で使う描画の部品（色・文字・光・粒・折れ線） */
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';

export type G = CanvasRenderingContext2D;
export type Rgb = readonly number[];
export type XY = readonly [x: number, y: number];
export const TAU = 2 * Math.PI;

export const unit = (v: number): number => clamp(v, 0, 1);
export const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
/** v が a から b へ進む間に、0 から 1 へなめらかに変わる */
export const ramp = (a: number, b: number, v: number): number => {
  const u = unit((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};
export const rgba = (c: Rgb, a = 1): string => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0}/${a.toFixed(3)})`;
export const blend = (a: Rgb, b: Rgb, u: number): number[] => a.map((v, i) => mix(v, b[i], u));
export const shade = (c: Rgb, k: number): number[] => c.map((v) => v * k);
const tint = (c: Rgb, u: number): number[] => c.map((v) => mix(v, 255, u));

/** 粒の色。紫外線は目に見えないので、紫で表す */
export const UV: Rgb = [178, 112, 255],
  MERCURY: Rgb = [196, 206, 216],
  ARGON: Rgb = [104, 122, 140];
/** 蛍光体が出す青・緑・赤 */
export const GLOWS: readonly Rgb[] = [
  [96, 146, 255],
  [108, 236, 128],
  [255, 112, 84],
];
/** 図の上の文字と、文字の縁の色。明るいテーマでも変えない */
export const INK = '#e8eef4',
  INK2 = '#d5dde4',
  HALO = 'rgb(8 12 16/.72)',
  LEAD = 'rgb(226 234 240/.75)';

/* ---------- 文字 ---------- */
let sans = '';
export function font(size: number, weight = 600): string {
  sans ||= cssVars()('--sans', 'sans-serif');
  return `${weight} ${size}px ${sans}`;
}
export interface TextStyle {
  color?: string;
  font?: string;
  align?: CanvasTextAlign;
  halo?: string;
  haloWidth?: number;
}
/** (x, y) に文字を書く。y は文字の高さの中央 */
export function text(g: G, s: string, x: number, y: number, o: TextStyle = {}): void {
  g.font = o.font ?? font(13);
  g.textAlign = o.align ?? 'left';
  g.textBaseline = 'middle';
  if (o.halo) {
    g.lineJoin = 'round';
    g.strokeStyle = o.halo;
    g.lineWidth = o.haloWidth ?? 4;
    g.strokeText(s, x, y);
  }
  g.fillStyle = o.color ?? INK;
  g.fillText(s, x, y);
}

/* ---------- 形 ---------- */
export function line(g: G, x0: number, y0: number, x1: number, y1: number): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}
export function disc(g: G, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
}
/** 上から光の当たる、角の丸い四角 */
export function block(g: G, x: number, y: number, w: number, h: number, r: number, c: Rgb): void {
  const q = g.createLinearGradient(0, y, 0, y + h);
  q.addColorStop(0, rgba(c));
  q.addColorStop(1, rgba(shade(c, 0.8)));
  g.fillStyle = q;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}
/** 光のにじみ */
export function glow(g: G, x: number, y: number, r: number, c: Rgb, a: number): void {
  if (a <= 0.004 || r <= 0) return;
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, rgba(c, a));
  q.addColorStop(0.35, rgba(c, a * 0.42));
  q.addColorStop(1, rgba(c, 0));
  g.fillStyle = q;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
/** 熱を表す 3 本の波線。(x, y) が中央の線の下の端 */
export function warmth(g: G, x: number, y: number, h: number, turn: number, a = 1): void {
  g.strokeStyle = rgba([255, 140, 84], a);
  g.lineWidth = 2;
  for (const k of [-1, 0, 1]) {
    g.beginPath();
    for (let i = 0; i <= 10; i++) g.lineTo(x + k * 8 + Math.sin(i * 0.9 + turn) * 2.4, y - (i * h) / 10);
    g.stroke();
  }
}

/* ---------- 粒 ---------- */
export function ball(g: G, x: number, y: number, r: number, c: Rgb, a = 1): void {
  const q = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  q.addColorStop(0, rgba(tint(c, 0.6), a));
  q.addColorStop(0.45, rgba(c, a));
  q.addColorStop(1, rgba(shade(c, 0.42), a));
  g.fillStyle = q;
  disc(g, x, y, r);
  g.fill();
}
export function electron(g: G, x: number, y: number, r: number): void {
  ball(g, x, y, r, [98, 208, 236]);
  g.fillStyle = '#fff';
  g.fillRect(x - r * 0.52, y - r * 0.14, r * 1.04, r * 0.28);
}
export function mercury(g: G, x: number, y: number, r: number, excited = false): void {
  ball(g, x, y, r, excited ? [214, 176, 255] : MERCURY);
  text(g, 'Hg', x, y + 0.5, { color: '#1b2229', font: font(r * 0.86, 700), align: 'center' });
}
/** 向き (vx, vy) へ飛ぶ紫外線の粒。len は波の長さ、swing は波の振れ幅 */
export function photon(g: G, x: number, y: number, vx: number, vy: number, len: number, swing = 4.5): void {
  const s = Math.hypot(vx, vy),
    ux = vx / s,
    uy = vy / s;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i <= 20; i++) {
    const u = i / 20,
      d = -u * len,
      q = Math.sin(u * TAU * 2.5) * swing * Math.sin(u * Math.PI);
    g.lineTo(x + ux * d - uy * q, y + uy * d + ux * q);
  }
  for (const [w, a] of [
    [6, 0.22],
    [2, 1],
  ]) {
    g.strokeStyle = rgba(UV, a);
    g.lineWidth = w;
    g.stroke();
  }
  glow(g, x, y, 11, UV, 0.8);
  g.fillStyle = rgba(tint(UV, 0.6));
  disc(g, x, y, 2.6);
  g.fill();
}
/** 向き (vx, vy) へ飛ぶ、見える光の粒。尾の長さが len */
export function streak(g: G, x: number, y: number, vx: number, vy: number, c: Rgb, len: number, a = 1): void {
  const s = Math.hypot(vx, vy),
    bx = x - (vx / s) * len,
    by = y - (vy / s) * len,
    q = g.createLinearGradient(x, y, bx, by);
  q.addColorStop(0, rgba(c, a));
  q.addColorStop(1, rgba(c, 0));
  g.strokeStyle = q;
  g.lineWidth = 3;
  g.lineCap = 'round';
  line(g, x, y, bx, by);
  glow(g, x, y, 12, c, a * 0.7);
  g.fillStyle = rgba(tint(c, 0.65), a);
  disc(g, x, y, 3);
  g.fill();
}

/* ---------- 折れ線 ---------- */
export class Path {
  readonly len: number;
  private readonly dist: number[] = [0];
  constructor(readonly p: readonly XY[]) {
    let s = 0;
    for (let i = 1; i < p.length; i++) {
      s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      this.dist.push(s);
    }
    this.len = s;
  }
  /** 始まりから s 進んだ所 */
  at(s: number): XY {
    const v = clamp(s, 0, this.len);
    let i = 1;
    while (i < this.p.length - 1 && this.dist[i] < v) i++;
    const u = (v - this.dist[i - 1]) / (this.dist[i] - this.dist[i - 1] || 1);
    return [mix(this.p[i - 1][0], this.p[i][0], u), mix(this.p[i - 1][1], this.p[i][1], u)];
  }
  trace(g: G): void {
    g.beginPath();
    for (const [x, y] of this.p) g.lineTo(x, y);
  }
}
/** 角を半径 r ほどで丸めた折れ線 */
export function rope(p: readonly XY[], r = 6): Path {
  const o: XY[] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1],
      la = Math.hypot(a[0] - b[0], a[1] - b[1]),
      lc = Math.hypot(c[0] - b[0], c[1] - b[1]),
      d = Math.min(r, la / 2, lc / 2);
    for (let k = 0; k <= 6; k++) {
      const u = k / 6,
        q = (j: 0 | 1): number =>
          (1 - u) ** 2 * mix(b[j], a[j], d / la) + 2 * u * (1 - u) * b[j] + u * u * mix(b[j], c[j], d / lc);
      o.push([q(0), q(1)]);
    }
  }
  o.push(p[p.length - 1]);
  return new Path(o);
}
