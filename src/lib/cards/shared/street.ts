/** 交差点の図柄（ra・sg）の共有部品。上から見た座標（x が右・y が手前・z が上）を斜めに映し、車を描く */
import { P, r1 } from '../draw';

export type XY = readonly [x: number, y: number];
export type Project = (x: number, y: number, z?: number) => XY;

/** 見る向き。turn は横の回転 [rad]、tilt は奥行きの縮み、up は高さの縮み */
export function eye(cx: number, cy: number, scale: number, turn: number, tilt: number, up: number): Project {
  const c = Math.cos(turn),
    s = Math.sin(turn);
  return (x, y, z = 0) => [cx + scale * (x * c - y * s), cy + scale * ((x * s + y * c) * tilt - z * up)];
}

export const shape = (p: readonly XY[]): string => `M${p.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`;
/** fc などの濃さは CSS で決まるので、外側の g で薄くする */
export const thin = (o: number, s: string): string => `<g opacity="${o}">${s}</g>`;

/** 輪郭を、中心から e だけ外へ広げる */
function grow(p: readonly XY[], e: number): string {
  const x = p.reduce((sum, q) => sum + q[0], 0) / p.length,
    y = p.reduce((sum, q) => sum + q[1], 0) / p.length;
  return shape(
    p.map(([a, b]) => {
      const l = Math.hypot(a - x, b - y) || 1;
      return [a + ((a - x) / l) * e, b + ((b - y) / l) * e];
    }),
  );
}
/** 点を囲む凸の輪郭 */
function hull(points: readonly XY[]): XY[] {
  const s = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    half = (list: XY[]): XY[] => {
      const h: XY[] = [];
      for (const v of list) {
        while (h.length > 1) {
          const a = h[h.length - 2],
            b = h[h.length - 1];
          if ((b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]) > 0) break;
          h.pop();
        }
        h.push(v);
      }
      h.pop();
      return h;
    };
  return [...half(s), ...half(s.reverse())];
}

/** 斜めから見た車。車体と屋根の 2 段 */
export function car(project: Project, x: number, y: number, h: number, color: string): string {
  const L = 2.7,
    W = 1.35,
    at = (a: number, b: number, z: number): XY =>
      project(x + a * Math.cos(h) - b * Math.sin(h), y + a * Math.sin(h) + b * Math.cos(h), z),
    slab = (x0: number, x1: number, w: number, z: number): XY[] => [
      at(x0, -w, z),
      at(x1, -w, z),
      at(x1, w, z),
      at(x0, w, z),
    ],
    body = hull([...slab(-L, L, W, 0.2), ...slab(-L, L, W, 1.5)]),
    roof = slab(-L * 0.52, L * 0.14, W * 0.8, 2.8),
    cabin = hull([...slab(-L * 0.76, L * 0.46, W * 0.92, 1.5), ...roof]);
  return (
    P('hd', grow(hull([...body, ...cabin]), 0.7)) +
    P(color, shape(body)) +
    P(color, shape(cabin)) +
    P('hd', shape(cabin), ' opacity=".45"') +
    P(color, shape(roof))
  );
}
