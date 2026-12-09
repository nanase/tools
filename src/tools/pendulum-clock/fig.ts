/**
 * 振り子時計の図の共通部（色・当たり判定・描く道具）。正面図と文字盤は fig-front.ts、展開図は fig-section.ts、
 * 部品の絵は fig-train.ts（歯車）・fig-escape.ts（脱進機と振り子）・fig-strike.ts（時打ち）にある。
 * f は Clock.snap() の写し、C は色。描くたびに cv.hits へ部品の当たり判定（画面の座標）を入れ、
 * 指した部品の名前を吹き出しに出す（client.ts）。同じ部品は id でどの図でも黄色で囲む
 */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { type Pt, RATIO, type Snap, SRATIO, TAU, type Train, W, type Wheel } from './model';

export interface Colors {
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  line2: string;
  surface: string;
  inset: string;
  screen: string;
  ch1: string;
  accent: string;
  go: string;
  goBg: string;
  st: string;
  stBg: string;
  mw: string;
  mwBg: string;
  steel: string;
  steel2: string;
  hot: string;
  hotBg: string;
  mono: string;
  sans: string;
}
export function readColors(): Colors {
  const v = cssVars();
  return {
    ink: v('--ink', '#15191c'),
    ink2: v('--ink-2', '#48505a'),
    ink3: v('--ink-3', '#687078'),
    line: v('--line', '#d5d9d3'),
    line2: v('--line-2', '#abb2aa'),
    surface: v('--surface', '#fafbf8'),
    inset: v('--inset', '#f0f2ed'),
    screen: v('--screen', '#f6f7f2'),
    ch1: v('--ch1', '#9a6c00'),
    accent: v('--accent', '#bf4308'),
    go: v('--pc-go', '#0a6e8a'),
    goBg: v('--pc-go-bg', '#dcebee'),
    st: v('--pc-st', '#9a6c00'),
    stBg: v('--pc-st-bg', '#f2e7cd'),
    mw: v('--pc-mw', '#5a4f8a'),
    mwBg: v('--pc-mw-bg', '#e6e2f2'),
    steel: v('--pc-steel', '#4a535a'),
    steel2: v('--pc-steel-2', '#79828a'),
    hot: v('--pc-hot', '#c0392b'),
    hotBg: v('--pc-hot-bg', '#f6d5cf'),
    mono: v('--mono', 'monospace'),
    sans: v('--sans', 'sans-serif'),
  };
}

/* ===== 当たり判定 ===== */
export interface Hit {
  id: string;
  name: string;
  sub?: string;
  /** 'c': 円 [cx, cy, r]、'r': 長方形 [x0, y0, x1, y1]（画面の座標） */
  t: 'c' | 'r';
  a: number[];
}
const HITS = new WeakMap<HTMLCanvasElement, Hit[]>();
export const hitsOf = (cv: HTMLCanvasElement): Hit[] => HITS.get(cv) ?? [];
/** 画面の点 (x, y) に当たる部品（後に入れたものほど手前） */
export function hitAt(cv: HTMLCanvasElement, x: number, y: number): Hit | null {
  const hs = hitsOf(cv);
  for (let i = hs.length - 1; i >= 0; i--) {
    const h = hs[i];
    if (
      h.t === 'r'
        ? x >= h.a[0] && x <= h.a[2] && y >= h.a[1] && y <= h.a[3]
        : Math.hypot(x - h.a[0], y - h.a[1]) <= h.a[2]
    )
      return h;
  }
  return null;
}

/* ===== キャンバス ===== */
export interface View {
  s: number;
  ox: number;
  oy: number;
}
const VIEWS = new WeakMap<HTMLCanvasElement, View>();
export const viewOf = (cv: HTMLCanvasElement): View | undefined => VIEWS.get(cv);
export interface Fit {
  ctx: CanvasRenderingContext2D;
  s: number;
  X: (x: number) => number;
  Y: (y: number) => number;
  hit: (h: Omit<Hit, 'a' | 't'>, shape: { c: Pt; r: number } | { box: [number, number, number, number] }) => void;
}
/** キャンバスを CSS の大きさに合わせ、世界の箱 [x0, y0, x1, y1]（mm、y は上が正）を中央に置く。shift は台の揺れ [mm] */
export function fitBox(cv: HTMLCanvasElement, box: readonly number[], pad = 6, shift = 0): Fit {
  const Wd = cv.clientWidth,
    Hd = cv.clientHeight,
    ctx = fitContext(cv, Wd, Hd, pixelRatio(Infinity)) as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, Wd, Hd);
  const [x0, y0, x1, y1] = box,
    s = Math.max(1e-6, Math.min((Wd - 2 * pad) / (x1 - x0), (Hd - 2 * pad) / (y1 - y0))),
    ox = (Wd - s * (x1 - x0)) / 2 - s * x0,
    oy = (Hd + s * (y1 - y0)) / 2 + s * y0;
  VIEWS.set(cv, { s, ox, oy });
  const hits: Hit[] = [];
  HITS.set(cv, hits);
  const X = (x: number) => ox + s * (x + shift),
    Y = (y: number) => oy - s * y;
  return {
    ctx,
    s,
    X,
    Y,
    hit: (h, sh) => {
      if ('c' in sh) hits.push({ ...h, t: 'c', a: [X(sh.c[0]), Y(sh.c[1]), Math.max(6, sh.r * s)] });
      else hits.push({ ...h, t: 'r', a: [X(sh.box[0]), Y(sh.box[3]), X(sh.box[2]), Y(sh.box[1])] });
    },
  };
}
export function text(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  o: { size?: number; w?: number; col?: string; align?: CanvasTextAlign; mono?: boolean; C: Colors; halo?: boolean },
): void {
  const { size = 13, w = 500, align = 'left', mono = false, C, halo = true } = o;
  ctx.font = `${w} ${size}px ${mono ? C.mono : C.sans}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (halo) {
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = C.surface;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = o.col ?? C.ink;
  ctx.fillText(str, x, y);
}
export const TR = (C: Colors, tr: Train): [string, string] =>
  tr === 'go' ? [C.go, C.goBg] : tr === 'st' ? [C.st, C.stBg] : [C.mw, C.mwBg];
export const circ = (
  ctx: CanvasRenderingContext2D,
  X: (x: number) => number,
  Y: (y: number) => number,
  s: number,
  cx: number,
  cy: number,
  r: number,
  ccw = false,
) => {
  ctx.moveTo(X(cx + r), Y(cy));
  ctx.arc(X(cx), Y(cy), Math.max(0, r * s), 0, TAU, ccw);
};
export const rotP = (pv: Pt, p: Pt, a: number): Pt => [
  pv[0] + (p[0] - pv[0]) * Math.cos(a) - (p[1] - pv[1]) * Math.sin(a),
  pv[1] + (p[0] - pv[0]) * Math.sin(a) + (p[1] - pv[1]) * Math.cos(a),
];
export const at = (p: Pt, r: number, a: number): Pt => [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)];

/* ===== 噛み合いの位相と回転 ===== */
function meshPhase(phi1: number, z1: number, z2: number, c1: Pt, c2: Pt): number {
  const a = Math.atan2(c2[1] - c1[1], c2[0] - c1[0]);
  return -(z1 / z2) * (phi1 - a) + a + Math.PI + Math.PI / z2;
}
export const PH: Record<string, { w: number; p: number }> = {};
for (const id in W) PH[id] = { w: 0, p: 0 };
for (const [a, b] of [
  ['bar', 'wi'],
  ['wi', 'w2'],
  ['w2', 'w3'],
  ['w3', 'esc'],
  ['sbar', 'si'],
  ['si', 'pw'],
  ['pw', 'lw'],
  ['lw', 'ww'],
  ['ww', 'fly'],
] as const)
  PH[b].p = meshPhase(PH[a].w, W[a].z ?? 1, W[b].pin?.z ?? 1, W[a].c, W[b].c);
PH.mw.w = meshPhase(0, 12, 36, W.cannon.c, W.mw.c);
PH.hw.w = meshPhase(PH.mw.w, 10, 40, W.mw.c, W.hw.c);
PH.cw.w = meshPhase(0, 8, 90, W.pw.c, W.cw.c);
/** 軸の角（数学の向き、反時計回りが正） */
export function arborAng(f: Snap, id: string): number {
  if (RATIO[id] !== undefined) return -RATIO[id] * f.adv;
  if (SRATIO[id] !== undefined) return -SRATIO[id] * f.s * TAU;
  return 0;
}
/** 時計の示す時刻の分（0 時からの分） */
export const minutesOf = (f: Snap): number => {
  const d = new Date(f.clockMs);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60 + d.getMilliseconds() / 60000;
};
/** 1 回転の長さ（ふつうの速さ）。時打ちは打つ数で */
export const PERIOD: Record<string, string> = {
  esc: '30 秒',
  w3: '6 分',
  w2: '1 時間',
  wi: '4 時間',
  bar: '24 時間',
  anc: '往復 1 秒',
  lw: '1 打ち',
  pw: '8 打ち',
  si: '20 打ち',
  sbar: '180 打ち',
  ww: '1/8 打ち',
  fly: '1/64 打ち',
  cw: '12 時間',
  cannon: '1 時間',
  mw: '3 時間',
  hw: '12 時間',
};
/** 吹き出しに出す部品の役割 */
const ROLE: Record<string, string> = {
  wi: '香箱の力を 2 番車へ',
  w2: '軸の前に分針',
  w3: '2 番車からがんぎ車へ速さを上げる',
  si: '時打ちの香箱の力をピン車へ',
  pw: 'ピン 8 本でハンマーを順に持ち上げる',
  lw: '切り欠きの壁が止めの爪に当たると時打ちの輪列が止まる',
  ww: '予告ピンを持つ。予告の間は持ち上げレバーの旗で止まる',
  cw: '縁の溝の間隔が打つ数（30 分の 1 打ち、正時の 1〜12 打ち）。止めレバーの尾が溝に落ちると打ち終わる',
};
export const subOf = (w: Wheel): string =>
  [ROLE[w.id] ?? '', w.z ? `${w.z} 歯` : '', PERIOD[w.id] ? `1 回転 ${PERIOD[w.id]}` : ''].filter(Boolean).join('・');
export function drawHL(
  cv: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  hl: string | null | undefined,
  C: Colors,
): void {
  if (!hl) return;
  ctx.save();
  ctx.strokeStyle = C.ch1;
  ctx.fillStyle = C.ch1;
  ctx.lineWidth = 2.5;
  for (const h of hitsOf(cv)) {
    if (h.id !== hl) continue;
    ctx.beginPath();
    if (h.t === 'r') ctx.rect(h.a[0] - 2, h.a[1] - 2, h.a[2] - h.a[0] + 4, h.a[3] - h.a[1] + 4);
    else ctx.arc(h.a[0], h.a[1], h.a[2] + 2, 0, TAU);
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
  }
  ctx.restore();
}
