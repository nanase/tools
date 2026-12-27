/**
 * サイフォンの図の共通部（色・線と文字・管の位置・長さと流量の書式）。断面図は section.ts で、例ごとの絵は
 * home.ts・cup.ts・toilet.ts・nature.ts・lab.ts、立体の道具は solid.ts、水と管は kit.ts、グラフは graph.ts にある。
 * 寸法は m（scenes.ts）で、図の範囲に収まるように縦横同じ倍率で描く。容器と管の形はモデルと同じ。
 * 器の厚み・台・床・地層などの周りの物は、実物の寸法に合わせて描き足す
 */

import { cssVars } from '@lib/ui/theme';
import type { Pt, Siphon } from './model';
import type { Scene } from './scenes';
import type { Vals } from './sim';

export const COL = {
  screen: '',
  grid: '',
  grid2: '',
  sink: '',
  ink: '',
  ink2: '',
  ch1: '',
  ch2: '',
  warn: '',
  low: '',
  mono: '',
  sans: '',
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  COL.screen = v('--screen');
  COL.grid = v('--grid');
  COL.grid2 = v('--grid-2');
  COL.sink = v('--screen-ink');
  COL.ink = v('--ink');
  COL.ink2 = v('--ink-2');
  COL.ch1 = v('--ch1');
  COL.ch2 = v('--ch2');
  COL.warn = v('--warn');
  COL.low = v('--sf-low');
  COL.mono = v('--mono');
  COL.sans = v('--sans');
}

export type G = CanvasRenderingContext2D;
export interface View {
  k: number;
  X: (x: number) => number;
  Z: (z: number) => number;
}
export const TAU = Math.PI * 2;
export function fitView(view: readonly number[], W: number, H: number, pad = 10): View {
  const [x0, x1, z0, z1] = view,
    k = Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (z1 - z0));
  const ox = (W - (x1 - x0) * k) / 2 - x0 * k,
    oz = (H + (z1 - z0) * k) / 2 + z0 * k;
  return { k, X: (x) => ox + x * k, Z: (z) => oz - z * k };
}

/* ---------- 描く道具 ---------- */
function poly(g: G, V: View, pts: readonly Pt[], close = true): void {
  g.beginPath();
  for (const [i, [x, z]] of pts.entries()) {
    if (i) g.lineTo(V.X(x), V.Z(z));
    else g.moveTo(V.X(x), V.Z(z));
  }
  if (close) g.closePath();
}
export function line(g: G, V: View, pts: readonly Pt[], col: string, lw: number, dash: number[] = []): void {
  poly(g, V, pts, false);
  g.setLineDash(dash);
  g.strokeStyle = col;
  g.lineWidth = lw;
  g.stroke();
  g.setLineDash([]);
}
/** 文字の占める範囲 [左, 上, 右, 下]（図の px） */
export type Box = readonly [number, number, number, number];
/** 描いている図に書いた文字の範囲。落差のラベルがほかの文字を避けるのに使い、drawScene が描き始めに空にする */
export const labels: Box[] = [];
export function label(
  g: G,
  txt: string,
  x: number,
  y: number,
  o: { size?: number; w?: number; color?: string; align?: CanvasTextAlign; mono?: boolean; halo?: boolean } = {},
): void {
  g.font = `${o.w ?? 500} ${o.size ?? 13}px ${o.mono ? COL.mono : COL.sans}`;
  g.textAlign = o.align ?? 'left';
  g.textBaseline = 'middle';
  if (o.halo !== false) {
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.strokeStyle = COL.screen;
    g.strokeText(txt, x, y);
  }
  g.fillStyle = o.color ?? COL.ink;
  g.fillText(txt, x, y);
  const w = g.measureText(txt).width,
    h = (o.size ?? 13) * 0.58,
    l = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  labels.push([l, y - h, l + w, y + h]);
}
/** 多角形を z ≤ h で切る */
export function clipBelow(pts: readonly Pt[], h: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length],
      ia = a[1] <= h,
      ib = b[1] <= h;
    if (ia) out.push(a);
    if (ia !== ib) out.push([a[0] + ((h - a[1]) * (b[0] - a[0])) / (b[1] - a[1]), h]);
  }
  return out;
}
/** 決まった並びの乱数（岩の凹凸・砂利） */
export function rnd(i: number): number {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** 辺を細かく分けて凹凸を付けた多角形（洞窟の壁） */
export function rough(pts: readonly Pt[], amp: number, seed: number, n = 6): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    for (let j = 0; j < n; j++) {
      const u = j / n,
        e = j === 0 ? 0 : (rnd(seed + i * 17 + j) - 0.5) * 2 * amp;
      const nx = -(b[1] - a[1]),
        nz = b[0] - a[0],
        L = Math.hypot(nx, nz) || 1;
      out.push([a[0] + (b[0] - a[0]) * u + (nx / L) * e, a[1] + (b[1] - a[1]) * u + (nz / L) * e]);
    }
  }
  return out;
}

/* ---------- 管 ---------- */
function tubeAt(S: Siphon, s: number): Pt {
  const p = S.pts;
  for (let i = 1; i < p.length; i++)
    if (s <= S.s[i] || i === p.length - 1) {
      const u = Math.min(1, Math.max(0, (s - S.s[i - 1]) / (S.s[i] - S.s[i - 1] || 1)));
      return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u];
    }
  return p[p.length - 1];
}
export function tubeSeg(g: G, V: View, S: Siphon, s0: number, s1: number): void {
  if (s1 <= s0) return;
  g.beginPath();
  const a = tubeAt(S, s0);
  g.moveTo(V.X(a[0]), V.Z(a[1]));
  for (let i = 1; i < S.pts.length; i++) if (S.s[i] > s0 && S.s[i] < s1) g.lineTo(V.X(S.pts[i][0]), V.Z(S.pts[i][1]));
  const b = tubeAt(S, s1);
  g.lineTo(V.X(b[0]), V.Z(b[1]));
  g.stroke();
}
/** from から to へ歩き、高さ z を超える最初の位置 */
export function sAtZ(S: Siphon, z: number, from: number, to: number): number {
  const N = 240;
  for (let i = 0; i <= N; i++) {
    const s = from + ((to - from) * i) / N;
    if (tubeAt(S, s)[1] > z) return s;
  }
  return to;
}
export const streamW = (S: Siphon, max: number) =>
  Math.max(1.5, Math.min(max, max * Math.sqrt(S.q / (S.qmax || S.q || 1))));

export interface Ctx {
  sc: Scene;
  g: G;
  V: View;
  S: Siphon;
  v: Vals;
  small: boolean;
  phase: number;
  pour: boolean;
}
export function len(m: number): string {
  return m < 1 ? `${(m * 100).toFixed(m < 0.1 ? 1 : 0)} cm` : `${m.toFixed(m < 10 ? 2 : 1)} m`;
}
/** 流量の換算 [倍率, 単位] */
export function qConv(u: Scene['qUnit']): [number, string] {
  return ({ 'L/min': [6e4, 'L/min'], 'mL/s': [1e6, 'mL/s'], 'L/s': [1e3, 'L/s'], 'm³/s': [1, 'm³/s'] } as const)[u] as [
    number,
    string,
  ];
}
export function dur(sec: number): string {
  if (sec < 120) return `${sec.toFixed(sec < 10 ? 1 : 0)} 秒`;
  if (sec < 7200) return `${(sec / 60).toFixed(sec < 600 ? 1 : 0)} 分`;
  return `${(sec / 3600).toFixed(1)} 時間`;
}
