/**
 * 三角形の並び。1 頂点は、位置・法線・色・光り方の 10 個の数。
 * 光り方は 0 が光らない、1 が家の灯り、2 が電線（損失の色）、3 がいつも点く灯り
 */
import { add, cross, mul, norm, sub, type V3 } from './math';

/** 光の強さに比例する色（0〜1） */
export type Color = readonly [number, number, number];
export type Glow = 0 | 1 | 2 | 3;
export const STRIDE = 10;
export const hex = (s: string): Color => {
  const n = Number.parseInt(s.slice(1), 16);
  return [((n >> 16) / 255) ** 2.2, (((n >> 8) & 255) / 255) ** 2.2, ((n & 255) / 255) ** 2.2];
};
const TAU = 2 * Math.PI;

export class Shape {
  readonly data: number[] = [];
  /** このあとに足す面の光り方 */
  glow: Glow = 0;

  private vertex(p: V3, n: V3, c: Color): void {
    this.data.push(...p, ...n, ...c, this.glow);
  }
  tri(a: V3, b: V3, c: V3, k: Color): void {
    const n = norm(cross(sub(b, a), sub(c, a)));
    for (const p of [a, b, c]) this.vertex(p, n, k);
  }
  /** 外から見て左回りの四角 */
  quad(a: V3, b: V3, c: V3, d: V3, k: Color): void {
    this.tri(a, b, c, k);
    this.tri(a, c, d, k);
  }
  /** 底の中心が (x, y, z) の箱 */
  box(x: number, y: number, z: number, w: number, h: number, l: number, k: Color): void {
    const at = (i: -1 | 1, j: 0 | 1, m: -1 | 1): V3 => [x + (i * w) / 2, y + j * h, z + (m * l) / 2];
    this.quad(at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1), k);
    this.quad(at(-1, 0, -1), at(1, 0, -1), at(1, 0, 1), at(-1, 0, 1), k);
    this.quad(at(-1, 0, 1), at(1, 0, 1), at(1, 1, 1), at(-1, 1, 1), k);
    this.quad(at(1, 0, -1), at(-1, 0, -1), at(-1, 1, -1), at(1, 1, -1), k);
    this.quad(at(1, 0, 1), at(1, 0, -1), at(1, 1, -1), at(1, 1, 1), k);
    this.quad(at(-1, 0, -1), at(-1, 0, 1), at(-1, 1, 1), at(-1, 1, -1), k);
  }
  /** 2 点を結ぶ円柱か円すい台。cap なら、ふたを付ける */
  rod(a: V3, b: V3, r0: number, r1: number, k: Color, n = 12, cap = true): void {
    const t = norm(sub(b, a)),
      u = norm(cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t)),
      w = cross(t, u),
      down = mul(t, -1);
    const out = (i: number): V3 => add(mul(u, Math.cos((i / n) * TAU)), mul(w, Math.sin((i / n) * TAU)));
    for (let i = 0; i < n; i++) {
      const p = out(i),
        q = out(i + 1),
        a0 = add(a, mul(p, r0)),
        a1 = add(a, mul(q, r0)),
        b1 = add(b, mul(q, r1)),
        b0 = add(b, mul(p, r1));
      this.vertex(a0, p, k);
      this.vertex(a1, q, k);
      this.vertex(b1, q, k);
      this.vertex(a0, p, k);
      this.vertex(b1, q, k);
      this.vertex(b0, p, k);
      if (!cap) continue;
      for (const v of [a, a1, a0]) this.vertex(v, down, k);
      for (const v of [b, b0, b1]) this.vertex(v, t, k);
    }
  }
  /** 球。sy は縦の倍率、bump は表面のでこぼこ（木の葉） */
  ball([x, y, z]: V3, r: number, k: Color, { sy = 1, n = 12, m = 8, bump = 0 } = {}): void {
    const at = (i: number, j: number): [V3, V3] => {
      const a = ((i % n) / n) * TAU,
        b = (j / m - 0.5) * Math.PI,
        q: V3 = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)],
        e = r * (1 + bump * Math.sin(q[0] * 5 + x * 3) * Math.sin(q[1] * 6 + z) * Math.sin(q[2] * 5 + 1));
      return [[x + q[0] * e, y + q[1] * e * sy, z + q[2] * e], q];
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = at(i, j),
          b = at(i + 1, j),
          c = at(i + 1, j + 1),
          d = at(i, j + 1);
        for (const [p, q] of [a, c, b, a, d, c]) this.vertex(p, q, k);
      }
  }
  /** 点の並びに沿う管 */
  tube(ps: readonly V3[], r: number, k: Color, n = 8): void {
    for (let i = 1; i < ps.length; i++) this.rod(ps[i - 1], ps[i], r, r, k, n, i === 1 || i === ps.length - 1);
  }
}

/** たるんだ電線の上の点。u は 0〜1 */
export const sag = (a: V3, b: V3, drop: number, u: number): V3 => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u - 4 * drop * u * (1 - u),
  a[2] + (b[2] - a[2]) * u,
];
/** 2 点の間に、たるませて張った細い線 */
export function cord(s: Shape, a: V3, b: V3, drop: number, r: number, k: Color): void {
  for (let i = 0; i < 6; i++) s.rod(sag(a, b, drop, i / 6), sag(a, b, drop, (i + 1) / 6), r, r, k, 6);
}
