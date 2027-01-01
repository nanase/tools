/** 拡大の図の canvas に重ねるもの: 長さの目盛り・押せる位置・分子の平均の向き */

import type { Stack } from '@lib/gfx/rods';
import { hull } from '@lib/gfx/view3d';
import { clamp } from '@lib/num/clamp';
import type { Area, Pt, Spot } from '@lib/ui/figure-notes';
import { type Bench, HALF } from './bench';
import { CH, type Clock, CW, DIGIT } from './clock';
import { text } from './glyph';
import { ATOMS, GROUP, type Swarm } from './mol';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const middle = (s: readonly Pt[]): Pt => [
  s.reduce((a, p) => a + p[0], 0) / s.length,
  s.reduce((a, p) => a + p[1], 0) / s.length,
];

/** 長さの目盛り。1 px の長さ mmpp [mm] から、切りのよい長さを選ぶ */
export function bar(g: CanvasRenderingContext2D, mmpp: number, A: Area): void {
  const [x0, h] = [A.x + 16, A.h];
  const raw = mmpp * 128;
  const e = 10 ** Math.floor(Math.log10(raw));
  const len = ([5, 2, 1].find((q) => q * e <= raw) ?? 1) * e;
  const px = len / mmpp;
  for (const [lw, c] of [
    [5, 'rgb(8 11 15/.85)'],
    [2, '#fff'],
  ] as const) {
    g.lineWidth = lw;
    g.strokeStyle = c;
    g.beginPath();
    g.moveTo(x0, h - 24);
    g.lineTo(x0, h - 16);
    g.lineTo(x0 + px, h - 16);
    g.lineTo(x0 + px, h - 24);
    g.stroke();
  }
  text(g, lengthOf(len), x0 + px / 2, h - 30, 12.5);
}
/** 長さ [mm] を、読みやすい単位で書く */
export function lengthOf(mm: number): string {
  if (mm >= 9.99) return `${Math.round(mm / 10)} cm`;
  if (mm >= 0.999) return `${Math.round(mm)} mm`;
  if (mm >= 0.999e-3) return `${Math.round(mm * 1e3)} µm`;
  return `${Number((mm * 1e6).toFixed(1))} nm`;
}

/** 画面の左上と大きさ [px] */
export type Rect = readonly [number, number, number, number];
/** 段から離れている間は、要素の名前を出さない */
const near = (z: number): boolean => Math.abs(z - Math.round(z)) <= 0.12;

/** 時計の画面と数字の、押せる位置 */
export function clockSpots(clock: Clock, R: Rect, A: Area, z: number): Spot[] {
  if (!near(z)) return [];
  const at = ([x, y]: Pt): Pt => [R[0] + (x / CW) * R[2], R[1] + (y / CH) * R[3]];
  if (z < 0.5) {
    const cx = R[0] + R[2] / 2;
    const bottom = R[1] + R[3];
    const [x0, y0] = clock.mid(clock.lv[1] > 0.5 ? 0 : 1, 5);
    /* 目印はコロンの 2 つの点の間に置く */
    const [a, b] = [at([x0 - 60, y0 - 110]), at([clock.mid(5, 2)[0] + 30, clock.mid(DIGIT, 2)[1] + 110])];
    return [
      {
        id: 'seg',
        at: [cx, R[1] - 46],
        to: [cx, a[1]],
        dot: at([450, 209]),
        shape: rect(a[0], a[1], b[0] - a[0], b[1] - a[1]),
      },
      { id: 'ground', at: [cx, bottom + 44], to: [cx, bottom - 12], shape: rect(...R) },
    ];
  }
  const seg = (i: number): Pt[] => clock.shape(DIGIT, i).map(at);
  /* 名前は、電圧のかかったセグメントに付ける。右上のセグメントを優先する */
  const lit = [0, 1, 2, 3, 4, 5, 6].filter((i) => clock.lv[DIGIT * 7 + i] > 0.5);
  const i = lit.includes(1) ? 1 : (lit[0] ?? 1);
  const c = middle(seg(i));
  const [bx, by] = clock.mid(DIGIT, 6);
  return [
    { id: 'seg', at: [Math.min(c[0] + 130, A.x + A.w - 60), c[1]], to: c, shape: seg(i), always: true },
    ...[0, 1, 2, 3, 4, 5, 6].filter((j) => j !== i).map((j): Spot => ({ id: 'seg', shape: seg(j) })),
    /* 数字の下の空いた部分に、線を引かずに置く */
    { id: 'ground', at: at([bx - 6, by + 70]), shape: rect(...R) },
  ];
}

/** 写真の画面と画素の、押せる位置。[fx, fy] は拡大する画素の中心 */
export function pixelSpots(R: Rect, grid: readonly [number, number], A: Area, [fx, fy]: Pt, z: number): Spot[] {
  if (!near(z)) return [];
  if (z < 0.5)
    return [
      {
        id: 'pick',
        at: [clamp(fx, A.x + 60, A.x + A.w - 60), fy + 44],
        to: [fx, fy + 9],
        dot: [fx, fy],
        shape: rect(fx - 13, fy - 13, 26, 26),
      },
      { id: 'screen', at: [R[0] + R[2] / 2, R[1] + 24], shape: rect(...R) },
    ];
  const [w, h] = [R[2] / grid[0], R[3] / grid[1]];
  const [x, y] = [fx - w / 2, fy - h / 2];
  /* 副画素は 1 画素を 3 つに分けた幅で、まわりが黒い仕切り */
  const sub = (k: number): Pt[] => rect(x + ((k + 0.09) * w) / 3, y + h * 0.045, (w * 0.82) / 3, h * 0.91);
  return [
    { id: 'cf', at: [fx, fy], shape: sub(1) },
    ...[0, 2].map((k): Spot => ({ id: 'cf', shape: sub(k) })),
    { id: 'pixel', at: [fx, Math.max(y - 24, 30)], to: [fx, y + 4], shape: rect(x, y, w, h), always: true },
    {
      id: 'black',
      at: [Math.min(x + w + 46, A.x + A.w - 48), clamp(y + h + 22, 0, A.h - 30)],
      to: [x + w, y + h],
      shape: rect(...R),
    },
  ];
}

export interface MolFigure {
  st: Stack;
  swarm: Swarm;
  bench: Bench;
  /** 1 px の長さ [nm] */
  nm: number;
  /** 平均の向きと、電圧がないときの向き */
  mean: readonly number[];
  rest: readonly number[];
  mono: boolean;
  width: (id: string) => number;
}
/** 分子の部分の押せる位置を返し、右下（狭い図では右上）に平均の向きと画素の明るさを描く */
export function molecule(g: CanvasRenderingContext2D, A: Area, f: MolFigure): Spot[] {
  const { st, nm, width } = f;
  const tall = A.w < 560;
  const at = f.swarm.hero.map((p) => st.px(p));
  /** 長い軸の lo〜hi にある原子を囲む形 */
  const wrap = (lo: number, hi: number, pad: number): Pt[] =>
    hull(
      ATOMS.flatMap((a, i): Pt[] => {
        if (a.p[0] < lo || a.p[0] >= hi) return [];
        const r = (a.k === 'h' ? 0.085 : 0.125) / nm + pad;
        return Array.from({ length: 10 }, (_, j) => {
          const t = (j * Math.PI) / 5;
          return [at[i][0] + r * Math.cos(t), at[i][1] + r * Math.sin(t)];
        });
      }),
    );
  const parts = (['n', 'ring', 'tail'] as const).map((id) => ({ id, s: wrap(GROUP[id][0], GROUP[id][1], 3) }));
  const [a, b] = [middle(parts[0].s), middle(parts[2].s)];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  /* 名前は分子の横へ出す。上か右になる側を選ぶ */
  let [nx, ny] = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
  if (nx < -0.2 || (Math.abs(nx) <= 0.2 && ny > 0)) [nx, ny] = [-nx, -ny];
  /** 囲みの縁の、名前に近い側の点 */
  const rim = (s: readonly Pt[], c: Pt, ux: number, uy: number): Pt => {
    const d = Math.max(...s.map((p) => (p[0] - c[0]) * ux + (p[1] - c[1]) * uy)) * 0.8;
    return [c[0] + ux * d, c[1] + uy * d];
  };
  const keep = (x: number, y: number, w: number): [number, number] => [
    clamp(x, A.x + w / 2 + 6, A.x + A.w - w / 2 - 6),
    clamp(y, tall ? 146 : 76, A.h - 30),
  ];
  const names = parts.map(({ id, s }) => {
    const c = middle(s);
    const w = width(id);
    const far = 0.3 / nm + 26 + Math.abs(nx) * (w / 2);
    return { id, at: keep(c[0] + nx * far, c[1] + ny * far, w), to: rim(s, c, nx, ny), dot: c, shape: s };
  });
  /* 分子が横を向いたときに名前どうしが重ならないように、左右へ広げる */
  const [n0, n1, n2] = [...names].sort((p, q) => p.at[0] - q.at[0]);
  if (Math.abs(ny) > 0.75)
    for (const [n, d] of [
      [n0, -1],
      [n2, 1],
    ] as const) {
      const lack = (width(n.id) + width(n1.id)) / 2 + 6 - Math.abs(n.at[0] - n1.at[0]);
      if (lack > 0) n.at[0] += d * lack;
    }
  const all = wrap(-9, 9, 5);
  const c = middle(parts[1].s);
  const w = width('all');
  const far = 0.3 / nm + 24 + Math.abs(nx) * (w / 2);

  const S = tall ? 84 : 104;
  const [bx, by] = [A.x + A.w - S - (tall ? 8 : 12), tall ? 8 : A.h - S - 40];
  const under = by + S + 19;
  meanDir(g, bx, by, S, f);
  if (f.mono) toViewer(g, st, A.x + A.w - 74, tall ? A.h - 24 : 34);
  pixelFace(g, bx - 86, by, S, f.bench);
  text(g, f.mono ? 'この数字' : 'この画素', bx - 47, under, 12.5);
  return [
    ...names,
    {
      id: 'all',
      at: keep(c[0] - nx * far, c[1] - ny * far, w),
      to: rim(all, c, -nx, -ny),
      shape: all,
      always: true,
    },
    { id: 'mean', at: [bx + S / 2, under], shape: rect(bx, by, S, S), always: true },
  ];
}
function card(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  g.fillStyle = 'rgb(8 11 15/.82)';
  g.strokeStyle = 'rgb(230 236 240/.34)';
  g.lineWidth = 1;
  g.beginPath();
  g.roundRect(x, y, w, h, 9);
  g.fill();
  g.stroke();
}
/** 平均の向き。点線は電圧がないとき */
function meanDir(g: CanvasRenderingContext2D, x: number, y: number, S: number, f: MolFigure): void {
  const o = f.st.px([0, 0, 0]);
  const dir = (v: readonly number[]): Pt => {
    const q = f.st.px([v[0] * 0.5, v[1] * 0.5, v[2] * 0.5]);
    const k = (S * 0.42) / (0.5 / f.nm);
    return [(q[0] - o[0]) * k, (q[1] - o[1]) * k];
  };
  card(g, x, y, S, S);
  const [cx, cy] = [x + S / 2, y + S / 2];
  const line = ([u, v]: Pt, lw: number, c: string, dash: number[]): void => {
    g.setLineDash(dash);
    g.lineCap = dash.length ? 'butt' : 'round';
    g.lineWidth = lw;
    g.strokeStyle = c;
    g.beginPath();
    g.moveTo(cx - u, cy - v);
    g.lineTo(cx + u, cy + v);
    g.stroke();
    g.setLineDash([]);
  };
  line(dir(f.mean), 6, '#ff7d9c', []);
  line(dir(f.rest), 2, '#f2f5f7', [5, 4]);
}
/** 2 色の図は横から見ているので、画面の手前がどちらかを矢印で示す */
function toViewer(g: CanvasRenderingContext2D, st: Stack, x: number, y: number): void {
  const [o, f] = [st.px([0, 0, 0]), st.px([0, 0, 0.5])];
  const m = Math.hypot(f[0] - o[0], f[1] - o[1]) || 1;
  const [ux, uy] = [(f[0] - o[0]) / m, (f[1] - o[1]) / m];
  text(g, '画面の手前', x - 46, y, 12.5);
  const [tx, ty] = [x + 30 + ux * 20, y + uy * 20];
  g.lineCap = g.lineJoin = 'round';
  for (const [lw, c] of [
    [5.5, 'rgb(8 11 15/.8)'],
    [2.2, '#e6e8e4'],
  ] as const) {
    g.lineWidth = lw;
    g.strokeStyle = c;
    g.beginPath();
    g.moveTo(x + 30 - ux * 20, y - uy * 20);
    g.lineTo(tx, ty);
    for (const k of [2.5, -2.5]) {
      const a = Math.atan2(uy, ux) + k;
      g.moveTo(tx, ty);
      g.lineTo(tx + 8 * Math.cos(a), ty + 8 * Math.sin(a));
    }
    g.stroke();
  }
}
/** 見ている画素（2 色では 1 桁）の、前から見た明るさと色 */
function pixelFace(g: CanvasRenderingContext2D, x: number, y: number, S: number, bench: Bench): void {
  const [hx, hy] = HALF[bench.look];
  const k = (S * 0.33) / hy;
  card(g, x, y, 78, S);
  g.save();
  g.translate(x + 39, y + S / 2);
  g.scale(k, k);
  g.beginPath();
  g.rect(-hx, -hy, 2 * hx, 2 * hy);
  g.clip();
  bench.face(g);
  g.restore();
}
