/**
 * 電球の部品の形を作る。共有の lib/gfx/solid.ts・mesh.ts は、切り開いた回転体・ねじ山・線に沿った位置を扱えず、
 * 頂点も使い回さない（コイルは頂点が十数万になる）ので使わない
 */
import { cross, dot, sub, unit, type V3 } from '@lib/gfx/rods';
import { add } from './camera';

const TAU = Math.PI * 2;
/** 断面の輪郭。[半径, 高さ] の並び */
export type Outline = readonly (readonly [number, number])[];
/** 曲線。u は 0〜1 */
export type Curve = (u: number) => V3;

export class Mesh {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  /** 線に沿った位置 0〜1 と、コイルの内側を向く度合い −1〜1。線のほかでは使わない */
  readonly ex: number[] = [];
  readonly idx: number[] = [];
  private get size(): number {
    return this.pos.length / 3;
  }
  private put(p: V3, n: V3, along = 0, inward = 0): void {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.ex.push(along, inward);
  }

  /** 曲線に沿う管。n は長さ、k はまわりを分ける数。axis はコイルの中心線で、渡すと内側を向く度合いを入れる */
  tube(
    path: Curve,
    r: number | ((u: number) => number),
    n: number,
    k: number,
    o: { u0?: number; u1?: number; axis?: Curve; cap?: boolean } = {},
  ): this {
    const { u0 = 0, u1 = 1, axis } = o;
    const base = this.size;
    const e = (u1 - u0) / n / 4;
    let N: V3 = [0, 0, 1];
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      const p = path(u);
      const t = unit(sub(path(u + e), path(u - e)));
      if (!i) N = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      /* 前の輪の向きを引き継ぎ、管がねじれないようにする */
      N = unit(add(N, t, -dot(N, t)));
      const B = cross(t, N);
      const R = typeof r === 'number' ? r : r(u);
      const inner = axis ? unit(sub(axis(u), p)) : null;
      for (let j = 0; j < k; j++) {
        const a = (TAU * j) / k;
        const d = add([N[0] * Math.cos(a), N[1] * Math.cos(a), N[2] * Math.cos(a)], B, Math.sin(a));
        this.put(add(p, d, R), d, u, inner ? dot(inner, d) : 0);
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < k; j++) {
        const a = base + i * k + j;
        const b = base + i * k + ((j + 1) % k);
        this.idx.push(a, b, a + k, b, b + k, a + k);
      }
    if (o.cap)
      for (const [i, front] of [
        [0, true],
        [n, false],
      ] as const) {
        const q = base + i * k;
        for (let j = 1; j < k - 1; j++) this.idx.push(q, ...(front ? [q + j + 1, q + j] : [q + j, q + j + 1]));
      }
    return this;
  }

  /** 縦の軸のまわりに回した形。cut は手前を切り開く角度の半分 [rad]、warp は位置ごとに半径を変える関数 */
  lathe(prof: Outline, o: { n?: number; cut?: number; warp?: (r: number, y: number, a: number) => number } = {}): this {
    const { n = 72, cut = 0, warp } = o;
    const base = this.size;
    const [a0, a1] = [Math.PI / 2 + cut, Math.PI / 2 + TAU - cut];
    const at = (i: number, a: number): V3 => {
      const [r0, y] = prof[i];
      const r = warp ? warp(r0, y, a) : r0;
      return [r * Math.cos(a), y, r * Math.sin(a)];
    };
    for (let i = 0; i < prof.length; i++)
      for (let j = 0; j <= n; j++) {
        const a = a0 + ((a1 - a0) * j) / n;
        const up = sub(at(Math.min(prof.length - 1, i + 1), a), at(Math.max(0, i - 1), a));
        const side = sub(at(i, a + 0.01), at(i, a - 0.01));
        let q = cross(up, side);
        /* 軸の上の点では向きが決まらないので、上か下に向ける */
        if (Math.hypot(...q) < 1e-9) q = [0, prof[i][1] > prof[Math.max(0, i - 1)][1] ? 1 : -1, 0];
        q = unit(q);
        if (dot(q, [Math.cos(a), 0, Math.sin(a)]) < -0.01) q = [-q[0], -q[1], -q[2]];
        this.put(at(i, a), q);
      }
    for (let i = 0; i < prof.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = base + i * (n + 1) + j;
        this.idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
      }
    return this;
  }

  /** 切り開いた回転体の切り口。外側と内側の輪郭の間を埋める */
  face(outer: Outline, inner: Outline, cut: number): this {
    for (const s of [1, -1]) {
      const a = Math.PI / 2 + s * cut;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const n: V3 = -s * c < 0 ? [-s * d, 0, s * c] : [s * d, 0, -s * c];
      const base = this.size;
      for (const i of outer.keys()) for (const [r, y] of [outer[i], inner[i]]) this.put([r * c, y, r * d], n);
      for (let i = 0; i < outer.length - 1; i++) {
        const q = base + i * 2;
        this.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }
    return this;
  }
}

/** 4 つの値 a・b・c・d の、b と c の間をなめらかに結ぶ（Catmull-Rom） */
const join = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
/** 輪郭の点を、なめらかにつないで n 倍に細かくする */
export function smoothed(p: Outline, n = 8): [number, number][] {
  const out: [number, number][] = [];
  const at = (i: number): readonly [number, number] => p[Math.min(p.length - 1, Math.max(0, i))];
  for (let i = 0; i < p.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      out.push([Math.max(0, join(a[0], b[0], c[0], d[0], k / n)), join(a[1], b[1], c[1], d[1], k / n)]);
    }
  const [r, y] = p[p.length - 1];
  return [...out, [r, y]];
}
/** 点をなめらかにつないだ曲線 */
export const through =
  (p: readonly V3[]): Curve =>
  (u) => {
    const n = p.length - 1;
    const x = Math.min(n - 1e-6, Math.max(0, u * n));
    const i = Math.floor(x);
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(n, i + 2)]];
    return [0, 1, 2].map((q) => join(a[q], b[q], c[q], d[q], x - i)) as V3;
  };
