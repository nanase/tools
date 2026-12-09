/**
 * サイフォンの図の共通部（色・描く道具・長さと流量の書式）。断面図は section.ts（例ごとの絵は home.ts・nature.ts・lab.ts）、
 * グラフは graph.ts にある。寸法は m（scenes.ts）で、図の範囲 view に収まるように縦横同じ倍率で描く。
 * 容器と管の形は模型と同じ。器の厚み・台・床・地層などの周りの物は、実物の寸法に合わせて描き足す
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
  water: '',
  wall: '',
  body: '',
  wood: '',
  rock: '',
  rock2: '',
  air: '',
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
  COL.water = v('--sf-water');
  COL.wall = v('--sf-wall');
  COL.body = v('--sf-body');
  COL.wood = v('--sf-wood');
  COL.rock = v('--sf-rock');
  COL.rock2 = v('--sf-rock2');
  COL.air = v('--sf-air');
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
export function poly(g: G, V: View, pts: readonly Pt[], close = true): void {
  g.beginPath();
  for (const [i, [x, z]] of pts.entries()) {
    if (i) g.lineTo(V.X(x), V.Z(z));
    else g.moveTo(V.X(x), V.Z(z));
  }
  if (close) g.closePath();
}
export function rr(g: G, V: View, x0: number, z0: number, x1: number, z1: number, r: number): void {
  g.beginPath();
  g.roundRect(V.X(x0), V.Z(z1), V.X(x1) - V.X(x0), V.Z(z0) - V.Z(z1), Math.max(0, r * V.k));
}
export function paint(g: G, fill: string | null, stroke: string | null, lw = 1.2): void {
  if (fill) {
    g.fillStyle = fill;
    g.fill('evenodd');
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.stroke();
  }
}
export function line(g: G, V: View, pts: readonly Pt[], col: string, lw: number, dash: number[] = []): void {
  poly(g, V, pts, false);
  g.setLineDash(dash);
  g.strokeStyle = col;
  g.lineWidth = lw;
  g.stroke();
  g.setLineDash([]);
}
/** 床・机の面: 線と下の斜線 */
export function floor(g: G, V: View, x0: number, x1: number, z: number): void {
  line(
    g,
    V,
    [
      [x0, z],
      [x1, z],
    ],
    COL.wall,
    1.4,
  );
  g.strokeStyle = COL.grid2;
  g.lineWidth = 1;
  g.beginPath();
  const y = V.Z(z);
  for (let x = V.X(x0); x < V.X(x1); x += 9) {
    g.moveTo(x, y + 1);
    g.lineTo(x - 6, y + 7);
  }
  g.stroke();
}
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
}
/** 多角形を z ≤ h で切る */
function clipBelow(pts: readonly Pt[], h: number): Pt[] {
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
function tubeSeg(g: G, V: View, S: Siphon, s0: number, s1: number): void {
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
function sAtZ(S: Siphon, z: number, from: number, to: number): number {
  const N = 240;
  for (let i = 0; i <= N; i++) {
    const s = from + ((to - from) * i) / N;
    if (tubeAt(S, s)[1] > z) return s;
  }
  return to;
}
/** 管の中の水: 満ちていれば全部、そうでなければ入口側は水位まで、下りは満ち具合だけとぎれとぎれ */
function tubeWater(g: G, V: View, S: Siphon, inner: number, phase: number): void {
  const sC = S.s[S.ic];
  g.lineWidth = inner;
  g.lineCap = 'butt';
  g.strokeStyle = COL.water;
  if (S.full) tubeSeg(g, V, S, 0, S.L);
  else if (S.vapor) {
    tubeSeg(g, V, S, 0, sAtZ(S, S.h1 + S.lift, 0, sC));
    tubeSeg(g, V, S, sAtZ(S, S.outRef + S.lift, S.L, sC), S.L);
  } else {
    if (S.h1 > S.zIn) tubeSeg(g, V, S, 0, sAtZ(S, S.h1, 0, sC));
    if (S.phi > 0.01) {
      g.setLineDash([Math.max(1, S.phi * 9), Math.max(1.5, (1 - S.phi) * 9)]);
      g.lineDashOffset = -phase * 40;
      tubeSeg(g, V, S, sC, S.L);
      g.setLineDash([]);
    }
    if (S.h1 >= S.zC - 1e-4 && S.q > 0) tubeSeg(g, V, S, 0, sC + (S.L - sC) * 0.12);
  }
  if (S.dst && S.h2 > S.zOut) tubeSeg(g, V, S, sAtZ(S, S.h2, S.L, sC), S.L);
}
/** 流れの点 */
function tubeDots(g: G, V: View, S: Siphon, r: number, sp: number, phase: number, from = 0): void {
  if (S.q <= 1e-9 || S.vapor || !(S.full || S.phi > 0.3)) return;
  g.fillStyle = COL.ch2;
  for (let s = from + (phase % 1) * sp; s < S.L; s += sp) {
    const [x, z] = tubeAt(S, s);
    g.beginPath();
    g.arc(V.X(x), V.Z(z), r, 0, TAU);
    g.fill();
  }
}
/** 管の本体（壁・中・水・点） */
export function tube(
  g: G,
  V: View,
  S: Siphon,
  wallCol: string,
  inCol: string,
  phase: number,
  small: boolean,
  minW = 5,
): number {
  const tw = Math.max(small ? 3 : minW, S.c.d * V.k + (small ? 1.5 : 3)),
    inner = Math.max(small ? 1.5 : 3, tw - (small ? 1.5 : 3));
  /* 端は切りっぱなし（開いた口）、曲がりは丸く */
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  g.strokeStyle = wallCol;
  g.lineWidth = tw;
  tubeSeg(g, V, S, 0, S.L);
  g.strokeStyle = inCol;
  g.lineWidth = inner;
  tubeSeg(g, V, S, 0, S.L);
  tubeWater(g, V, S, inner, phase);
  if (!small) tubeDots(g, V, S, Math.max(1.2, inner * 0.28), Math.max(tw * 2.4, 14) / V.k, phase);
  return inner;
}
/** 容器の水（多角形を水位で切る） */
export function vesselWater(g: G, V: View, pts: readonly Pt[], h: number, z0: number): void {
  if (h <= z0 + 1e-6) return;
  const wp = clipBelow(pts, h);
  if (wp.length < 3) return;
  poly(g, V, wp);
  g.fillStyle = COL.water;
  g.fill();
  const xs = wp.filter((p) => Math.abs(p[1] - h) < 1e-9).map((p) => p[0]);
  if (xs.length >= 2)
    line(
      g,
      V,
      [
        [Math.min(...xs), h],
        [Math.max(...xs), h],
      ],
      COL.ch2,
      1.5,
    );
}
/** 落ちる水の筋 */
export function stream(g: G, V: View, x: number, z0: number, z1: number, w: number, dx = 0): void {
  g.strokeStyle = COL.water;
  g.lineWidth = w;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(V.X(x), V.Z(z0));
  g.quadraticCurveTo(V.X(x + dx), V.Z(z0), V.X(x + dx * 1.3), V.Z(z1));
  g.stroke();
  g.lineCap = 'round';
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
