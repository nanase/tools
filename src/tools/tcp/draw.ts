/** 動く絵の部品: 斜め上から見た箱と板を canvas に描く */
import type { Iso, Pt } from '@lib/gfx/iso';
import type { Faces } from './colors';

export type G = CanvasRenderingContext2D;
export function poly(g: G, ps: readonly Pt[], fill: string): void {
  g.beginPath();
  for (const [i, p] of ps.entries()) i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}
export function line(g: G, ps: readonly Pt[], stroke: string, w: number, dash: number[] = []): void {
  g.beginPath();
  for (const [i, p] of ps.entries()) i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]);
  g.strokeStyle = stroke;
  g.lineWidth = w;
  g.lineCap = g.lineJoin = 'round';
  g.setLineDash(dash);
  g.stroke();
  g.setLineDash([]);
}
/** 箱。(x, y, z) は底の面の中心 */
export function cube(g: G, I: Iso, x: number, y: number, z: number, s: number, c: Faces, h = s): void {
  const a = s / 2,
    p = (u: number, v: number, w: number): Pt => I.pt(x + u * a, y + v * a, z + w);
  poly(g, [p(-1, 1, 0), p(1, 1, 0), p(1, 1, h), p(-1, 1, h)], c[2]);
  poly(g, [p(1, -1, 0), p(1, 1, 0), p(1, 1, h), p(1, -1, h)], c[1]);
  poly(g, [p(-1, -1, h), p(1, -1, h), p(1, 1, h), p(-1, 1, h)], c[0]);
}
/** 送り直しの印。箱の上の白い丸 */
export function dot(g: G, I: Iso, x: number, y: number, z: number, r: number, c: string): void {
  const [a, b] = I.pt(x, y, z);
  g.beginPath();
  g.ellipse(a, b, r * I.s * 1.22, r * I.s * 0.71, 0, 0, 7);
  g.fillStyle = c;
  g.fill();
}
export function cross(g: G, [x, y]: Pt, r: number): void {
  const d: Pt[][] = [
    [
      [x - r, y - r],
      [x + r, y + r],
    ],
    [
      [x + r, y - r],
      [x - r, y + r],
    ],
  ];
  for (const l of d) line(g, l, '#fff', r * 0.95);
  for (const l of d) line(g, l, '#d23b2f', r * 0.5);
}
/** 折れ線を長さの割合 f だけ進んだ点 */
export function along(ps: readonly (readonly [number, number])[], f: number): [number, number] {
  let L = 0;
  const d = ps.slice(1).map((p, i) => {
    const l = Math.abs(p[0] - ps[i][0]) + Math.abs(p[1] - ps[i][1]);
    L += l;
    return l;
  });
  let r = Math.max(0, Math.min(1, f)) * L;
  for (let i = 0; i < d.length; i++) {
    if (r <= d[i] || i === d.length - 1) {
      const k = d[i] ? r / d[i] : 0;
      return [ps[i][0] + (ps[i + 1][0] - ps[i][0]) * k, ps[i][1] + (ps[i + 1][1] - ps[i][1]) * k];
    }
    r -= d[i];
  }
  return [ps[0][0], ps[0][1]];
}
/** 待ち行列の棚。1 段に 10 個並べ、下の段の出口から出ていく。番号 i は出口からの順 */
export const PER = 10;
/** 1 段の高さ。段が増えたら低くして、棚が家に重ならないようにする */
export const step = (cap: number, cell: number): number => cell * Math.min(1, 9 / (cap / PER));
export function slot(i: number, y0: number, cell: number, dz = cell): [y: number, z: number] {
  const k = Math.max(0, i),
    lv = Math.floor(k / PER),
    r = k - lv * PER,
    /* 端では次の段へ上がる */
    up = Math.max(0, r - (PER - 1)),
    q = Math.min(r, PER - 1);
  return [y0 - (lv % 2 ? PER - 1 - q : q) * cell, (lv + up) * dz];
}
