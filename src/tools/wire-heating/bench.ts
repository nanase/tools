/**
 * 配線の発熱のページの図の、実物の部品（端子台・電線・はんだ・碍子・台）を canvas に描く道具。
 * 部品の色はテーマで変えない。温度を塗る面には、ここの陰影を重ねない
 */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { mix } from '@lib/gfx/color';
import { colorbar, type G } from './paint';

export type P2 = readonly [number, number];

/** 場面の文字と記号の色（暗い場面に合わせて、テーマによらず決めておく） */
export const SC = {
  ink: '#f1f3f1',
  sub: '#b9c2c7',
  edge: '#14181b',
  rad: '#f2c230',
  air: '#5fd0e8',
  warn: '#ff6f7c',
};
/** 材質ごとの面の色 [上, 手前, 横] */
export const MATS = {
  /** 机に敷いた耐熱のマット */
  mat: ['#2b3338', '#1f262a', '#1a2024'],
  /** 後ろの壁 */
  wall: ['#171b1e', '#171b1e', '#171b1e'],
  /** 木の台 */
  wood: ['#6b5340', '#4d3b2d', '#3d2f24'],
  /** 端子の金具 */
  metal: ['#c3c9cc', '#949ca1', '#6d757a'],
  brass: ['#d3b267', '#a5853f', '#7a612c'],
  /** 熱を逃がさない端子の陶器 */
  cera: ['#dcd8cc', '#b6b1a3', '#8f8a7d'],
  /** 基材の切り口 */
  fr4: ['#8b9450', '#7f884a', '#59613a'],
  copper: ['#d08a55', '#a9683a', '#7d4a28'],
  tin: ['#c9ced1', '#9ba3a8', '#70787d'],
  red: ['#c4483f', '#96322c', '#6c231f'],
  black: ['#4a5157', '#32383d', '#22272b'],
} as const;
/** 線の材料ごとの、温度を塗らない端の色 [明るい・中間・暗い] */
export const METAL: Record<string, readonly [string, string, string]> = {
  cu: ['#e0a070', '#b56f3e', '#7d4a28'],
  al: ['#dfe3e6', '#aab1b6', '#767d82'],
  ag: ['#eceeee', '#b9bebf', '#80868a'],
  au: ['#f0d27c', '#c39a3c', '#86682a'],
  fe: ['#b3b1ae', '#7f7e7c', '#545352'],
  nc: ['#c6c4bd', '#8f8d87', '#605e5a'],
  w: ['#b8bdc2', '#83898f', '#565b60'],
};
export type Mat = keyof typeof MATS;

export const path = (g: G, ps: readonly P2[], close = true): void => {
  g.beginPath();
  ps.forEach((p, k) => {
    if (k) g.lineTo(p[0], p[1]);
    else g.moveTo(p[0], p[1]);
  });
  if (close) g.closePath();
};
export const fillPoly = (g: G, ps: readonly P2[], col: string): void => {
  g.fillStyle = col;
  path(g, ps);
  g.fill();
};
/** 丸い棒（電線・針金）。暗い側・中間・明るい筋の 3 段。光は左上から */
export function rod(g: G, ps: readonly P2[], w: number, m: Mat, cap: CanvasLineCap = 'round'): void {
  const [hi, mid, lo] = MATS[m];
  g.lineJoin = 'round';
  g.lineCap = cap;
  const st = (d: number, ww: number, col: string) => {
    g.strokeStyle = col;
    g.lineWidth = ww;
    path(
      g,
      ps.map((p): P2 => [p[0] - d * 0.5, p[1] - d]),
      false,
    );
    g.stroke();
  };
  st(0, w, lo);
  st(w * 0.1, w * 0.68, mid);
  st(w * 0.2, w * 0.24, hi);
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
}
/** 手前を向く面が (x0, y0)〜(x1, y1) で、奥へ (dx, dy) だけ延びる箱（dx は右、dy は上） */
export function slab(g: G, m: Mat, x0: number, y0: number, x1: number, y1: number, dx: number, dy: number): void {
  const [t, f, r] = MATS[m];
  fillPoly(
    g,
    [
      [x0, y0],
      [x0 + dx, y0 - dy],
      [x1 + dx, y0 - dy],
      [x1, y0],
    ],
    t,
  );
  fillPoly(
    g,
    [
      [x1, y0],
      [x1 + dx, y0 - dy],
      [x1 + dx, y1 - dy],
      [x1, y1],
    ],
    r,
  );
  g.fillStyle = f;
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
}
/** 縁取りした文字。暗い場面の上でも、温度の色の上でも読める */
export function tag(g: G, s: string, x: number, y: number, col = SC.ink): void {
  g.lineJoin = 'round';
  g.strokeStyle = SC.edge;
  g.lineWidth = 4;
  g.strokeText(s, x, y);
  g.fillStyle = col;
  g.fillText(s, x, y);
  g.lineJoin = 'miter';
}
/** 最高の点のマーク。淡い黄の上でも見えるよう、暗い線で縁取る */
export function ring(g: G, x: number, y: number, r: number): void {
  for (const [c, w] of [
    [SC.edge, 3.4],
    [SC.ink, 1.5],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  }
}

/** 動かない部品の絵。大きさと key が同じ間は描き直さない */
export interface Still {
  key: string;
  cv: HTMLCanvasElement | null;
}
export const still = (): Still => ({ key: '', cv: null });
export function stamp(g: G, st: Still, key: string, w: number, h: number, draw: (g: G) => void): void {
  const d = pixelRatio(Infinity),
    k = `${key}|${w}|${h}|${d}`;
  st.cv ??= document.createElement('canvas');
  if (st.key !== k) {
    st.key = k;
    const c = fitContext(st.cv, w, h, d) as G;
    c.clearRect(0, 0, w, h);
    draw(c);
  }
  g.drawImage(st.cv, 0, 0, w, h);
}
export const shade = (c: string, u: number): string => mix(c, u > 0 ? '#ffffff' : '#000000', Math.abs(u));
/** 断面の電流密度の色。0 = 流れない、1 = 表面 */
export const jcol = (u: number): string => mix('#1b2a32', SC.air, Math.max(0, Math.min(1, u)));
/** 図の右端の温度の目盛り。後ろの電線が透けないよう、暗い列を敷く */
export function sceneBar(g: G, w: number, h: number, bh: number, lo: number, hi: number, under = false): void {
  g.fillStyle = SC.edge;
  g.fillRect(w - 24, 0, 24, h);
  colorbar(g, w - 18, 16, bh, lo, hi, { ink: SC.sub, line: SC.edge, edge: SC.edge }, under);
}
