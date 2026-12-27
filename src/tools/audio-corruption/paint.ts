/** 図の色と、波形を描く道具 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import type { Span, State } from './hurt';

export interface Ink {
  /** 文字の色 3 段 */
  ink: string;
  ink2: string;
  ink3: string;
  surface: string;
  /** 元のままの音・崩れた音・壊した所・時刻だけずれた音 */
  ok: string;
  bad: string;
  hit: string;
  shift: string;
}
export function inks(): Ink {
  const v = cssVars();
  return {
    ink: v('--ink'),
    ink2: v('--ink-2'),
    ink3: v('--ink-3'),
    surface: v('--surface'),
    ok: v('--ch2'),
    bad: v('--sp1'),
    hit: v('--ic-red'),
    shift: v('--sp5'),
  };
}
export const SANS = 'system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';
/** 図の大きさに合わせて描画の準備をする。隠れていれば null */
export function open(cv: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } | null {
  const r = cv.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const g = fitContext(cv, r.width, r.height, pixelRatio(2));
  if (!g) return null;
  g.clearRect(0, 0, r.width, r.height);
  return { g, w: r.width, h: r.height };
}
/** #rrggbb の色を a の濃さにする */
export const alpha = (hex: string, a: number): string => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16} ${(n >> 8) & 255} ${n & 255} / ${a})`;
};
/** 横軸: 時刻 t0〜t1 [サンプル] を x から w の幅に置く */
export interface View {
  t0: number;
  t1: number;
  x: number;
  w: number;
}
export const xOf = (v: View, t: number): number => v.x + ((t - v.t0) / (v.t1 - v.t0)) * v.w;
/** 図の高さに収まらない大きい振れを、lim の手前でなめらかに抑える。0 なら何もしない */
const soft = (v: number, lim: number): number => (lim ? lim * Math.tanh(v / lim) : v);
/** 音の波を、列ごとの最小と最大で描く。段ごとに点が少ないときは線でつなぐ */
function wave(
  g: CanvasRenderingContext2D,
  y: Float32Array,
  v: View,
  cy: number,
  amp: number,
  color: string,
  a = v.t0,
  b = v.t1,
  lim = 0,
): void {
  const per = (v.t1 - v.t0) / v.w,
    x0 = Math.max(v.x, xOf(v, a)),
    x1 = Math.min(v.x + v.w, xOf(v, b));
  if (x1 <= x0) return;
  g.save();
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 1.4;
  g.lineJoin = 'round';
  if (per < 3) {
    g.beginPath();
    const s = Math.max(0, Math.floor(a)),
      e = Math.min(y.length - 1, Math.ceil(b));
    for (let i = s; i <= e; i++) {
      const X = xOf(v, i),
        Y = cy - soft(y[i], lim) * amp;
      if (i === s) g.moveTo(X, Y);
      else g.lineTo(X, Y);
    }
    g.stroke();
  } else {
    g.beginPath();
    for (let X = Math.floor(x0); X < x1; X++) {
      const s = Math.max(0, Math.floor(v.t0 + (X - v.x) * per)),
        e = Math.min(y.length, Math.ceil(v.t0 + (X + 1 - v.x) * per));
      let lo = 9,
        hi = -9;
      for (let i = s; i < e; i++) {
        if (y[i] < lo) lo = y[i];
        if (y[i] > hi) hi = y[i];
      }
      if (hi < lo) continue;
      lo = soft(lo, lim);
      hi = soft(hi, lim);
      g.rect(X, cy - hi * amp - 0.6, 1.02, (hi - lo) * amp + 1.2);
    }
    g.fill();
  }
  g.restore();
}
const colorOf = (k: Ink, s: State): string => (s === 2 ? k.bad : s === 1 ? k.shift : k.ok);
/** 音の波を、崩れ方の色で塗り分けて描く */
export function spans(
  g: CanvasRenderingContext2D,
  k: Ink,
  y: Float32Array,
  s: readonly Span[],
  v: View,
  cy: number,
  amp: number,
  lim = 0,
): void {
  for (const p of s)
    if (p.st !== 3 && p.t1 >= v.t0 && p.t0 <= v.t1)
      wave(g, y, v, cy, amp, colorOf(k, p.st), Math.max(p.t0, v.t0), Math.min(p.t1, v.t1), p.st === 2 ? lim : 0);
}
