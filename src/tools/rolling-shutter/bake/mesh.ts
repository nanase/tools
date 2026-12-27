/**
 * 題材の立体の三角形の並び。単位は m で、x が右（進む向き）、y が上、z が手前。
 * 1 頂点は位置・法線・色・材質（粗さ、金属らしさ、模様の番号）・模様の座標の 14 個の数
 */
import { parseRgb } from '@lib/gfx/color';
import { polygonize, type Sdf } from './sdf';

export const FLOATS = 14;
export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];

/** 模様の番号。gl.ts のシェーダの id と合わせる */
export const TEX = {
  none: 0,
  asphalt: 1,
  grass: 2,
  ribs: 4,
  wood: 5,
  concrete: 6,
  dirt: 7,
  glow: 8,
  decal: 9,
  shadow: 10,
  cloth: 13,
  louver: 14,
  /** ステンレスの外板（わずかに波打つ） */
  steel: 15,
  /** 影だけを落とし、自分は見えない */
  ghost: 17,
  /** 向こうが透けるガラス。影は落とさない */
  pane: 18,
} as const;

export interface Mat {
  c: V3;
  rough: number;
  metal: number;
  tex: number;
}
const toLin = (v: number): number => (v / 255) ** 2.2;
/** CSS の色と材質 */
export function mat(css: string, rough = 0.6, metal = 0, tex: number = TEX.none): Mat {
  const [r, g, b] = parseRgb(css);
  return { c: [toLin(r), toLin(g), toLin(b)], rough, metal, tex };
}

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: V3): V3 => {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** 点と向きを移す変換（向きは回転だけ） */
interface Xf {
  p(v: V3): V3;
  n(v: V3): V3;
}
const ID: Xf = { p: (v) => v, n: (v) => v };
/** y 軸のまわりに a だけ回してから、d だけ動かす */
export function xfY(a: number, d: V3 = [0, 0, 0], s = 1): Xf {
  const c = Math.cos(a) * s;
  const k = Math.sin(a) * s;
  const r = (v: V3): V3 => [c * v[0] + k * v[2], v[1] * s, -k * v[0] + c * v[2]];
  return { p: (v) => add(r(v), d), n: (v) => norm(r(v)) };
}
export const mirrorX: Xf = { p: (v) => [-v[0], v[1], v[2]], n: (v) => [-v[0], v[1], v[2]] };

/** GPU へ送る形に詰めた立体 */
export interface Part {
  /** 1 頂点 STRIDE バイトの並び */
  data: ArrayBuffer;
  count: number;
  /** 奥行きの範囲（奥・手前） */
  z: readonly [number, number];
}
/** 1 頂点のバイト数: 位置 f32×3、法線 i16×3 と金属らしさ i16、色 u16×3 と粗さ u16、模様の座標 u16×2、模様の番号 u8 と余り */
export const STRIDE = 36;

export class Mesh {
  data = new Float32Array(FLOATS * 3 * 4096);
  count = 0;
  private xf: Xf = ID;

  /** f の中で足す形を、変換 x で移す（重ねて使える） */
  at(x: Xf, f: () => void): void {
    const o = this.xf;
    this.xf = { p: (v) => o.p(x.p(v)), n: (v) => o.n(x.n(v)) };
    f();
    this.xf = o;
  }

  vert(p: V3, n: V3, m: Mat, u = 0, v = 0): void {
    const need = (this.count + 1) * FLOATS;
    if (need > this.data.length) {
      const d = new Float32Array(this.data.length * 2);
      d.set(this.data);
      this.data = d;
    }
    const q = this.xf.p(p);
    const k = this.xf.n(n);
    const d = this.data;
    const o = this.count * FLOATS;
    d[o] = q[0];
    d[o + 1] = q[1];
    d[o + 2] = q[2];
    d[o + 3] = k[0];
    d[o + 4] = k[1];
    d[o + 5] = k[2];
    d[o + 6] = m.c[0];
    d[o + 7] = m.c[1];
    d[o + 8] = m.c[2];
    d[o + 9] = m.rough;
    d[o + 10] = m.metal;
    d[o + 11] = m.tex;
    d[o + 12] = u;
    d[o + 13] = v;
    this.count++;
  }
  /** m をまるごと足す（変換はしない） */
  add(m: Mesh): this {
    const n = this.count * FLOATS;
    const k = m.count * FLOATS;
    if (n + k > this.data.length) {
      const d = new Float32Array(n + k);
      d.set(this.data.subarray(0, n));
      this.data = d;
    }
    this.data.set(m.data.subarray(0, k), n);
    this.count += m.count;
    return this;
  }
  pack(): Part {
    const n = this.count;
    const data = new ArrayBuffer(n * STRIDE);
    const F = new Float32Array(data);
    const I = new Int16Array(data);
    const U = new Uint16Array(data);
    const B = new Uint8Array(data);
    const u16 = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 65535);
    let zF = Infinity;
    let zN = -Infinity;
    for (let i = 0; i < n; i++) {
      const d = this.data;
      const o = i * FLOATS;
      const b = i * STRIDE;
      for (let k = 0; k < 3; k++) {
        F[b / 4 + k] = d[o + k];
        I[b / 2 + 6 + k] = Math.round(d[o + 3 + k] * 32767);
        U[b / 2 + 10 + k] = u16(d[o + 6 + k]);
      }
      I[b / 2 + 9] = Math.round(d[o + 10] * 32767);
      U[b / 2 + 13] = u16(d[o + 9]);
      U[b / 2 + 14] = u16(d[o + 12]);
      U[b / 2 + 15] = u16(d[o + 13]);
      B[b + 32] = d[o + 11];
      zF = Math.min(zF, d[o + 2]);
      zN = Math.max(zN, d[o + 2]);
    }
    return { data, count: n, z: [zF, zN] };
  }
  /** 平らな三角形 */
  tri(a: V3, b: V3, c: V3, m: Mat): void {
    const n = norm(cross(sub(b, a), sub(c, a)));
    this.vert(a, n, m);
    this.vert(b, n, m);
    this.vert(c, n, m);
  }
  quad(a: V3, b: V3, c: V3, d: V3, m: Mat): void {
    const n = norm(cross(sub(b, a), sub(d, a)));
    const q: [V3, number, number][] = [
      [a, 0, 1],
      [b, 1, 1],
      [c, 1, 0],
      [a, 0, 1],
      [c, 1, 0],
      [d, 0, 0],
    ];
    for (const [p, u, v] of q) this.vert(p, n, m, u, v);
  }
  /** 看板とプレートの画像（左下 a から反時計回り）。r は画像の中の範囲 [u0, v0, u1, v1] */
  decal(a: V3, b: V3, c: V3, d: V3, r: readonly number[], rough = 0.5): void {
    const n = norm(cross(sub(b, a), sub(d, a)));
    const m: Mat = { c: [1, 1, 1], rough, metal: 0, tex: TEX.decal };
    const [u0, v0, u1, v1] = r;
    for (const [p, u, v] of [
      [a, u0, v1],
      [b, u1, v1],
      [c, u1, v0],
      [a, u0, v1],
      [c, u1, v0],
      [d, u0, v0],
    ] as [V3, number, number][])
      this.vert(p, n, m, u, v);
  }
  /** 直方体（中心と大きさ）。b だけ角を落とす */
  box(c: V3, s: V3, m: Mat, b = 0): void {
    const h: V3 = [s[0] / 2, s[1] / 2, s[2] / 2];
    const r = Math.min(b, h[0] * 0.99, h[1] * 0.99, h[2] * 0.99);
    const P = (x: number, y: number, z: number, k: number): V3 => {
      const v: [number, number, number] = [c[0] + x * (h[0] - r), c[1] + y * (h[1] - r), c[2] + z * (h[2] - r)];
      v[k] += [x, y, z][k] * r;
      return v;
    };
    const S = [-1, 1];
    for (let k = 0; k < 3; k++)
      for (const s0 of S) {
        const i = (k + 1) % 3;
        const j = (k + 2) % 3;
        const pt = (a: number, d: number): V3 => {
          const v = [0, 0, 0];
          v[k] = s0;
          v[i] = a;
          v[j] = d;
          return P(v[0], v[1], v[2], k);
        };
        const q = [pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1)];
        if (s0 < 0) q.reverse();
        this.quad(q[0], q[1], q[2], q[3], m);
      }
    if (r <= 0) return;
    const nk = (k: number, x: number): V3 => [k === 0 ? x : 0, k === 1 ? x : 0, k === 2 ? x : 0];
    // 辺（両側の面の法線をなめらかにつなぐ）
    for (let k = 0; k < 3; k++) {
      const i = (k + 1) % 3;
      const j = (k + 2) % 3;
      for (const a of S)
        for (const d of S) {
          const pt = (t: number, f: number): V3 => {
            const v = [0, 0, 0];
            v[k] = t;
            v[i] = a;
            v[j] = d;
            return P(v[0], v[1], v[2], f);
          };
          const A = pt(-1, i);
          const B = pt(1, i);
          const C = pt(1, j);
          const D = pt(-1, j);
          const n1 = nk(i, a);
          const n2 = nk(j, d);
          for (const [p, n] of [
            [A, n1],
            [B, n1],
            [C, n2],
            [A, n1],
            [C, n2],
            [D, n2],
          ] as [V3, V3][])
            this.vert(p, n, m);
        }
    }
    for (const x of S)
      for (const y of S)
        for (const z of S) {
          this.vert(P(x, y, z, 0), [x, 0, 0], m);
          this.vert(P(x, y, z, 1), [0, y, 0], m);
          this.vert(P(x, y, z, 2), [0, 0, z], m);
        }
  }
  /** 直方体（両端の座標） */
  slab(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: Mat, b = 0): void {
    this.box([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0], m, b);
  }
  /** 格子の点 g[i][j] を張る（法線は周りからなめらかに）。loopJ は j の両端をつなぐ */
  grid(g: readonly (readonly V3[])[], m: Mat | ((i: number, j: number) => Mat), loopJ = false, flip = false): void {
    const I = g.length;
    const J = g[0].length;
    const w = (j: number) => (loopJ ? (j + J) % J : Math.min(J - 1, Math.max(0, j)));
    const N = g.map((row, i) =>
      row.map((_, j) => {
        const a = sub(g[Math.min(I - 1, i + 1)][j], g[Math.max(0, i - 1)][j]);
        const b = sub(g[i][w(j + 1)], g[i][w(j - 1)]);
        const n = norm(cross(a, b));
        return flip ? mul(n, -1) : n;
      }),
    );
    for (let i = 0; i < I - 1; i++)
      for (let j = 0; j < (loopJ ? J : J - 1); j++) {
        const k = w(j + 1);
        const M = typeof m === 'function' ? m(i, j) : m;
        for (const [a, b] of [
          [i, j],
          [i + 1, j],
          [i + 1, k],
          [i, j],
          [i + 1, k],
          [i, k],
        ])
          this.vert(g[a][b], N[a][b], M, a / (I - 1), b / J);
      }
  }
  /** 軸 o → d のまわりの回転体。prof は [軸に沿った長さ, 半径] */
  lathe(o: V3, d: V3, prof: readonly V2[], m: Mat | ((i: number, j: number) => Mat), n = 32, sharp = false): void {
    const ax = norm(d);
    const t: V3 = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const e1 = norm(cross(t, ax));
    const e2 = cross(ax, e1);
    const ring = ([l, r]: V2): V3[] =>
      Array.from({ length: n }, (_, j) => {
        const a = (2 * Math.PI * j) / n;
        return add(add(o, mul(ax, l)), add(mul(e1, r * Math.cos(a)), mul(e2, r * Math.sin(a))));
      });
    if (!sharp) {
      this.grid(prof.map(ring), m, true);
      return;
    }
    for (let i = 0; i < prof.length - 1; i++)
      this.grid([ring(prof[i]), ring(prof[i + 1])], typeof m === 'function' ? (_, j) => m(i, j) : m, true);
  }
  /** 円柱（円すいの台）。両端にふたをする */
  cyl(a: V3, b: V3, r0: number, m: Mat, r1 = r0, n = 20): void {
    const L = Math.hypot(...sub(b, a));
    this.lathe(
      a,
      sub(b, a),
      [
        [0, 0],
        [0, r0],
        [L, r1],
        [L, 0],
      ],
      m,
      n,
      true,
    );
  }
  /** 点を順につなぐ管 */
  tube(pts: readonly V3[], r: number | ((t: number) => number), m: Mat, n = 10): void {
    let e1: V3 = [0, 0, 0];
    const rad = typeof r === 'number' ? () => r : r;
    const g = pts.map((p, i) => {
      const d = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      if (i === 0) e1 = norm(cross(Math.abs(d[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], d));
      else e1 = norm(sub(e1, mul(d, e1[0] * d[0] + e1[1] * d[1] + e1[2] * d[2])));
      const e2 = cross(d, e1);
      const R = rad(i / (pts.length - 1));
      return Array.from({ length: n }, (_, j) => {
        const a = (2 * Math.PI * j) / n;
        return add(p, add(mul(e1, R * Math.cos(a)), mul(e2, R * Math.sin(a))));
      });
    });
    this.grid(g, m, true);
    for (const [k, s] of [
      [0, 1],
      [g.length - 1, -1],
    ]) {
      const ring = g[k];
      for (let j = 0; j < n; j++) {
        const q = ring[(j + 1) % n];
        if (s > 0) this.tri(pts[k], ring[j], q, m);
        else this.tri(pts[k], q, ring[j], m);
      }
    }
  }
  ball(c: V3, r: number | V3, m: Mat, n = 20): void {
    const R: V3 = typeof r === 'number' ? [r, r, r] : r;
    const k = n >> 1;
    const g = Array.from({ length: k + 1 }, (_, i) => {
      const b = (Math.PI * i) / k;
      return Array.from({ length: n }, (_, j) => {
        const a = (2 * Math.PI * j) / n;
        return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)] as V3;
      });
    });
    const P = (d: V3): V3 => [c[0] + d[0] * R[0], c[1] + d[1] * R[1], c[2] + d[2] * R[2]];
    const N = (d: V3): V3 => norm([d[0] / R[0], d[1] / R[1], d[2] / R[2]]);
    for (let i = 0; i < k; i++)
      for (let j = 0; j < n; j++) {
        const q = (j + 1) % n;
        for (const d of [g[i][j], g[i][q], g[i + 1][q], g[i][j], g[i + 1][q], g[i + 1][j]]) this.vert(P(d), N(d), m);
      }
  }
  /** xy 平面の多角形を z0 から z1 まで押し出す（手前の縁を b だけ落とす） */
  prism(poly: readonly V2[], z0: number, z1: number, m: Mat, side: Mat = m, b = 0): void {
    let P = poly.slice();
    let A = 0;
    for (let i = 0; i < P.length; i++) {
      const q = P[(i + 1) % P.length];
      A += P[i][0] * q[1] - q[0] * P[i][1];
    }
    if (A < 0) P = P.reverse();
    const inset = b > 0 ? offset(P, -b) : P;
    const T = earcut(inset);
    for (const [i, j, k] of T) {
      this.tri([...inset[i], z1], [...inset[j], z1], [...inset[k], z1], m);
      this.tri([...P[i], z0], [...P[k], z0], [...P[j], z0], side);
    }
    for (let i = 0; i < P.length; i++) {
      const j = (i + 1) % P.length;
      this.quad([...P[i], z0], [...P[j], z0], [...P[j], z1 - b], [...P[i], z1 - b], side);
      if (b > 0) this.quad([...P[i], z1 - b], [...P[j], z1 - b], [...inset[j], z1], [...inset[i], z1], m);
    }
  }
  /**
   * 距離の式で決めた形を、間隔 h の格子で三角形にする。
   * paint は塗り分け。式が正の所を、その材質に替える（三角形を境で切るので、縁がぎざぎざにならない）
   */
  sdf(f: Sdf, lo: V3, hi: V3, h: number, m: Mat, paint: readonly (readonly [(p: V3) => number, Mat])[] = []): void {
    const { pos, nrm, idx } = polygonize(f, lo, hi, h);
    type C = readonly [V3, V3];
    const at = (i: number): C => [
      [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]],
      [nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2]],
    ];
    const put = (T: readonly C[], k: number, M: Mat): void => {
      if (k === paint.length) {
        for (const [p, n] of T) this.vert(p, n, M, p[0], p[1]);
        return;
      }
      const [g, M2] = paint[k];
      const d = T.map(([p]) => g(p));
      const up = d.filter((v) => v > 0).length;
      if (up === 0 || up === 3) {
        put(T, k + 1, up ? M2 : M);
        return;
      }
      // 1 点だけが違う側にある。その点を先頭にして切る
      const i = d.findIndex((v) => v > 0 === (up === 1));
      const [A, B, D] = [T[i], T[(i + 1) % 3], T[(i + 2) % 3]];
      const cut = (q: C, dq: number): C => {
        const t = d[i] / (d[i] - dq);
        return [mix3(A[0], q[0], t), norm(mix3(A[1], q[1], t))];
      };
      const e = cut(B, d[(i + 1) % 3]);
      const h2 = cut(D, d[(i + 2) % 3]);
      const [mA, mB] = up === 1 ? [M2, M] : [M, M2];
      put([A, e, h2], k + 1, mA);
      put([e, B, D], k + 1, mB);
      put([e, D, h2], k + 1, mB);
    };
    for (let t = 0; t < idx.length; t += 3) put([at(idx[t]), at(idx[t + 1]), at(idx[t + 2])], 0, m);
  }
}

/** 反時計回りの多角形を d だけ広げる（負は縮める） */
function offset(P: readonly V2[], d: number): V2[] {
  const n = P.length;
  return P.map((p, i) => {
    const a = P[(i + n - 1) % n];
    const c = P[(i + 1) % n];
    const u = [p[0] - a[0], p[1] - a[1]];
    const v = [c[0] - p[0], c[1] - p[1]];
    const lu = Math.hypot(u[0], u[1]) || 1;
    const lv = Math.hypot(v[0], v[1]) || 1;
    const n1 = [u[1] / lu, -u[0] / lu];
    const n2 = [v[1] / lv, -v[0] / lv];
    const s = [n1[0] + n2[0], n1[1] + n2[1]];
    const k = Math.max(0.4, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (s[0] / k) * d, p[1] + (s[1] / k) * d] as V2;
  });
}
/** 反時計回りの単純な多角形を三角形に分ける */
function earcut(P: readonly V2[]): [number, number, number][] {
  const I = P.map((_, i) => i);
  const out: [number, number, number][] = [];
  const cr = (a: V2, b: V2, c: V2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (I.length > 3 && guard++ < 5000) {
    let cut = false;
    for (let i = 0; i < I.length; i++) {
      const a = I[(i + I.length - 1) % I.length];
      const b = I[i];
      const c = I[(i + 1) % I.length];
      if (cr(P[a], P[b], P[c]) <= 1e-12) continue;
      let ok = true;
      for (const k of I) {
        if (k === a || k === b || k === c) continue;
        if (cr(P[a], P[b], P[k]) >= 0 && cr(P[b], P[c], P[k]) >= 0 && cr(P[c], P[a], P[k]) >= 0) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      out.push([a, b, c]);
      I.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) I.splice(0, 1);
  }
  if (I.length === 3) out.push([I[0], I[1], I[2]]);
  return out;
}
/** 2 次・3 次のベジェを含む輪郭を点の並びにする（数の並び [x,y] は直線、[c…,x,y] は曲線） */
export function path(start: V2, segs: readonly (readonly number[])[], n = 8): V2[] {
  const out: V2[] = [start];
  let [x, y] = start;
  for (const s of segs) {
    if (s.length === 2) out.push([s[0], s[1]]);
    else
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        if (s.length === 4)
          out.push([u * u * x + 2 * u * t * s[0] + t * t * s[2], u * u * y + 2 * u * t * s[1] + t * t * s[3]]);
        else
          out.push([
            u ** 3 * x + 3 * u * u * t * s[0] + 3 * u * t * t * s[2] + t ** 3 * s[4],
            u ** 3 * y + 3 * u * u * t * s[1] + 3 * u * t * t * s[3] + t ** 3 * s[5],
          ]);
      }
    x = s[s.length - 2];
    y = s[s.length - 1];
  }
  return out;
}
/** 折れ線を、長さ d ごとに細かく分ける */
export function dense(P: readonly V2[], d: number): V2[] {
  const out: V2[] = [P[0]];
  for (let i = 1; i < P.length; i++) {
    const [a, b] = [P[i - 1], P[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}
/** 透ける窓ガラス。粗さの欄に濃さを入れる */
export const PANE = mat('#0d1a20', 0.2, 0, TEX.pane);
/** 影だけを落とすコピー */
export function ghost(m: Mesh): Mesh {
  const g = new Mesh();
  g.data = m.data.slice(0, m.count * FLOATS);
  g.count = m.count;
  for (let i = 0; i < g.count; i++) {
    const o = i * FLOATS;
    if (g.data[o + 11] !== TEX.pane && g.data[o + 11] !== TEX.shadow) g.data[o + 11] = TEX.ghost;
    else g.data[o + 1] = -1e3;
  }
  return g;
}
