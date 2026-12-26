/** 場面の形を組む。長さはメートル、上が +y。頂点は 位置 3・法線 3・貼り絵の座標 2・色 3・材質 1 の 12 個 */
export type V3 = readonly [number, number, number];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const lerp3 = (a: V3, b: V3, t: number): V3 => add(a, mul(sub(b, a), t));

/** 貼り絵。[ファイル名, 1 枚の幅 m] */
export const TEX = {
  pave: 1.8,
  asphalt: 3,
  brick: 3,
  plaster: 3.2,
  conc: 1.6,
  wood: 1.2,
  floor: 1.89,
  bark: 1.2,
  grass: 3.1,
  soil: 2.7,
} as const;
export type Tex = keyof typeof TEX;

/** 材質の番号。0〜7 は貼り絵の層、8 は単色、9 は葉（光が少し透ける）、10 は光る面 */
export const FLAT = 8,
  LEAF = 9,
  GLOW = 10;
export type Mat = { t?: Tex; c?: V3; m?: number };

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Mesh {
  readonly v: number[] = [];
  readonly i: number[] = [];
  readonly tex: Tex[] = [];
  /** 影を落とす三角形の、添字の数。後ろに足した背景は影を落とさない */
  cast = 0;
  private cur: { m: number; c: V3; s: number } = { m: FLAT, c: [0.8, 0.8, 0.8], s: 1 };

  use(o: Mat): this {
    let m = o.m ?? FLAT,
      s = 1;
    if (o.t) {
      if (!this.tex.includes(o.t)) this.tex.push(o.t);
      m = this.tex.indexOf(o.t);
      s = TEX[o.t];
    }
    this.cur = { m, c: o.c ?? [1, 1, 1], s };
    return this;
  }
  private vert(p: V3, n: V3, u: number, w: number): number {
    const { m, c, s } = this.cur;
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u / s, w / s, c[0], c[1], c[2], m);
    return this.v.length / 12 - 1;
  }
  /** 点 o から a・b の向きに広がる面。cell ごとに分ける（明るさを頂点ごとに持つため） */
  patch(o: V3, a: V3, b: V3, cell = 0.35, uv0: readonly [number, number] = [0, 0]): this {
    const la = len(a),
      lb = len(b),
      na = Math.max(1, Math.min(90, Math.ceil(la / cell))),
      nb = Math.max(1, Math.min(90, Math.ceil(lb / cell))),
      n = norm(cross(a, b)),
      s = this.v.length / 12;
    for (let y = 0; y <= nb; y++)
      for (let x = 0; x <= na; x++)
        this.vert(add(o, add(mul(a, x / na), mul(b, y / nb))), n, uv0[0] + (la * x) / na, uv0[1] + (lb * y) / nb);
    for (let y = 0; y < nb; y++)
      for (let x = 0; x < na; x++) {
        const k = s + y * (na + 1) + x;
        this.i.push(k, k + 1, k + na + 2, k, k + na + 2, k + na + 1);
      }
    return this;
  }
  /** 箱。c は中心、h は半分の長さ、ax は 3 本の軸。長い向きに木目が沿う */
  box(
    c: V3,
    h: V3,
    ax: readonly [V3, V3, V3] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    cell = 0.35,
  ): this {
    const long = h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2,
      off = (c[0] * 7.13 + c[1] * 3.7 + c[2] * 5.9) % 1;
    for (let k = 0; k < 3; k++)
      for (const s of [1, -1]) {
        let p = (k + 1) % 3,
          q = (k + 2) % 3;
        /* u の向きを長いほうにそろえる */
        let flip = s < 0;
        if (q === long) {
          [p, q] = [q, p];
          flip = !flip;
        }
        const A = mul(ax[p], 2 * h[p]),
          B = mul(ax[q], 2 * h[q] * (flip ? -1 : 1)),
          o = add(add(c, mul(ax[k], s * h[k])), add(mul(ax[p], -h[p]), mul(ax[q], flip ? h[q] : -h[q])));
        this.patch(o, A, B, cell, [off * 3, (off * 5 + k * 0.37) % 1]);
      }
    return this;
  }
  /** 2 点の間の角材 */
  beam(a: V3, b: V3, w: number, d: number, up: V3 = [0, 1, 0], cell = 0.35): this {
    const y = norm(sub(b, a)),
      ref: V3 = Math.abs(dot(y, up)) > 0.95 ? [1, 0, 0] : up,
      x = norm(cross(ref, y)),
      z = cross(x, y);
    return this.box(lerp3(a, b, 0.5), [w / 2, len(sub(b, a)) / 2, d / 2], [x, y, z], cell);
  }
  /** 先の細る丸い棒 */
  rod(a: V3, b: V3, ra: number, rb = ra, n = 10, seg = 1, cap = true): this {
    const y = norm(sub(b, a)),
      x = norm(cross(Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], y)),
      z = cross(y, x),
      L = len(sub(b, a)),
      s = this.v.length / 12;
    for (let j = 0; j <= seg; j++)
      for (let k = 0; k <= n; k++) {
        const t = (k / n) * 2 * Math.PI,
          r = ra + ((rb - ra) * j) / seg,
          d = add(mul(x, Math.cos(t)), mul(z, Math.sin(t)));
        this.vert(add(lerp3(a, b, j / seg), mul(d, r)), d, (k / n) * 2 * Math.PI * ra, (L * j) / seg);
      }
    for (let j = 0; j < seg; j++)
      for (let k = 0; k < n; k++) {
        const o = s + j * (n + 1) + k;
        this.i.push(o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1);
      }
    if (cap)
      for (const [p, r, d] of [
        [a, ra, mul(y, -1)],
        [b, rb, y],
      ] as const) {
        const c = this.vert(p, d, 0, 0);
        for (let k = 0; k <= n; k++) {
          const t = (k / n) * 2 * Math.PI;
          this.vert(add(p, mul(add(mul(x, Math.cos(t)), mul(z, Math.sin(t))), r)), d, r * Math.cos(t), r * Math.sin(t));
          if (k) this.i.push(c, ...(p === a ? [c + k + 1, c + k] : [c + k, c + k + 1]));
        }
      }
    return this;
  }
  /** 折れ線に沿う丸い棒 */
  pipe(ps: readonly V3[], r: number, n = 10): this {
    for (let k = 1; k < ps.length; k++) {
      this.rod(ps[k - 1], ps[k], r, r, n, 1, k === 1 || k === ps.length - 1);
      if (k > 1) this.ball(ps[k - 1], r, n, 6);
    }
    return this;
  }
  /** 縦の軸のまわりに回した形。p は [半径, 高さ] */
  lathe(c: V3, p: readonly (readonly [number, number])[], n = 40): this {
    const s = this.v.length / 12;
    p.forEach(([r, h], j) => {
      const a = p[Math.max(0, j - 1)],
        b = p[Math.min(p.length - 1, j + 1)],
        t = norm([b[1] - a[1], -(b[0] - a[0]), 0]);
      for (let k = 0; k <= n; k++) {
        const th = (k / n) * 2 * Math.PI,
          C = Math.cos(th),
          S = Math.sin(th);
        this.vert([c[0] + r * C, c[1] + h, c[2] + r * S], norm([t[0] * C, t[1], t[0] * S]), th * 0.3, h);
      }
    });
    for (let j = 0; j < p.length - 1; j++)
      for (let k = 0; k < n; k++) {
        const o = s + j * (n + 1) + k;
        this.i.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2);
      }
    return this;
  }
  ball(c: V3, r: number, n = 32, m = 20): this {
    return this.lathe(
      c,
      Array.from({ length: m + 1 }, (_, j) => {
        const t = (j / m - 0.5) * Math.PI;
        return [r * Math.cos(t), r * Math.sin(t)] as const;
      }),
      n,
    );
  }
  /** ほかの形を、ずらして足す */
  merge(o: Mesh, d: V3): this {
    const s = this.v.length / 12,
      map = o.tex.map((t) => {
        if (!this.tex.includes(t)) this.tex.push(t);
        return this.tex.indexOf(t);
      });
    for (let k = 0; k < o.v.length; k += 12)
      this.v.push(
        o.v[k] + d[0],
        o.v[k + 1] + d[1],
        o.v[k + 2] + d[2],
        ...o.v.slice(k + 3, k + 11),
        o.v[k + 11] < 8 ? map[o.v[k + 11]] : o.v[k + 11],
      );
    if (o.cast && !this.cast) this.cast = this.i.length + o.cast;
    for (const i of o.i) this.i.push(i + s);
    return this;
  }
  /** 葉 1 枚。中央で少し折れた六角形 */
  leaf(p: V3, dir: V3, up: V3, size: number, wide = 0.55): this {
    const y = norm(dir),
      x = norm(cross(y, up)),
      n = cross(x, y),
      at = (u: number, w: number, b: number): V3 =>
        add(p, add(mul(y, w * size), add(mul(x, u * size * wide), mul(n, b * size)))),
      s = this.v.length / 12;
    for (const [u, w, b] of [
      [0, 0, 0],
      [0.42, 0.28, 0.08],
      [0.4, 0.62, 0.07],
      [0, 1, -0.06],
      [-0.4, 0.62, 0.07],
      [-0.42, 0.28, 0.08],
    ])
      this.vert(at(u, w, b), norm(add(n, mul(x, -u * 0.5))), u, w);
    this.i.push(s, s + 1, s + 2, s, s + 2, s + 3, s, s + 3, s + 4, s, s + 4, s + 5);
    return this;
  }
  /** 地面。中央は細かく、離れるほど粗い格子にする */
  ground(y: number, fine: number, far: number, cell: number, c: readonly [number, number] = [0, 0], mottle = 0): this {
    const g: number[] = [];
    for (let x = 0; x < fine; x += cell) g.push(x);
    for (let x = fine, d = cell; x < far; x += d, d *= 1.35) g.push(x);
    g.push(far);
    const xs = [
        ...g
          .slice(1)
          .reverse()
          .map((x) => -x),
        ...g,
      ],
      n = xs.length,
      s = this.v.length / 12;
    const base = this.cur.c;
    for (const z of xs)
      for (const x of xs) {
        /* 貼り絵の繰り返しが目立たないよう、広いむらを付ける */
        const k =
          1 +
          mottle *
            (Math.sin(x * 0.9 + 1.3 * Math.sin(z * 0.7)) * 0.5 +
              Math.sin(z * 1.7 + 0.8 * x + 2) * 0.3 +
              Math.sin(x * 0.23 - z * 0.31) * 0.6);
        this.cur.c = mul(base, k);
        this.vert([x + c[0], y, z + c[1]], [0, 1, 0], x + c[0], z + c[1]);
      }
    this.cur.c = base;
    for (let j = 0; j < n - 1; j++)
      for (let k = 0; k < n - 1; k++) {
        const o = s + j * n + k;
        this.i.push(o, o + n, o + 1, o + 1, o + n, o + n + 1);
      }
    return this;
  }
}
