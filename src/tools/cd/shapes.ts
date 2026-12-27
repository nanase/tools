/** 部品の形を三角形で組む。長さは mm で、Y が上 */
export type V3 = readonly [number, number, number];
type P2 = readonly [number, number];
/** 4×4 の行列（列ごと） */
export type M4 = Float32Array;
const TAU = Math.PI * 2;

export const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const move = (x: number, y: number, z: number): M4 =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
export const rotY = (a: number): M4 => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
};
export const rotZ = (a: number): M4 => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
};
/** 右の行列から順に当てる積 */
export function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

/** 頂点 1 つの数の個数（位置 3・法線 3） */
export const STRIDE = 6;
export class Shape {
  readonly data: number[] = [];
  tri(a: V3, b: V3, c: V3, na: V3, nb = na, nc = na): this {
    this.data.push(...a, ...na, ...b, ...nb, ...c, ...nc);
    return this;
  }
  quad(a: V3, b: V3, c: V3, d: V3, n: V3 = unit(cross(minus(b, a), minus(c, a)))): this {
    return this.tri(a, b, c, n).tri(a, c, d, n);
  }
  /** ほかの形を m だけ動かして足す */
  add(o: Shape, m?: M4): this {
    const { data } = o;
    for (let i = 0; i < data.length; i += 3) {
      const [x, y, z] = [data[i], data[i + 1], data[i + 2]];
      if (!m) this.data.push(x, y, z);
      else {
        /* 法線は向きだけを変える */
        const w = i % STRIDE ? 0 : 1;
        for (let r = 0; r < 3; r++) this.data.push(m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r] * w);
      }
    }
    return this;
  }
}
/** いくつかの形をまとめる */
export const group = (...parts: readonly Shape[]): Shape => parts.reduce((s, p) => s.add(p), new Shape());

/** 断面 [半径, 高さ] を Y 軸のまわりに回す。断面は、外側を表にして下から上へ並べる */
export function lathe(ps: readonly P2[], seg = 48): Shape {
  const s = new Shape();
  for (let i = 0; i + 1 < ps.length; i++) {
    const [r0, y0] = ps[i],
      [r1, y1] = ps[i + 1],
      l = Math.hypot(r1 - r0, y1 - y0) || 1,
      nr = (y1 - y0) / l,
      ny = (r0 - r1) / l,
      at = (r: number, y: number, t: number): V3 => [r * Math.cos(t), y, -r * Math.sin(t)];
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU,
        b = ((k + 1) / seg) * TAU,
        na = at(nr, ny, a),
        nb = at(nr, ny, b),
        far = at(r1, y1, b),
        near = at(r0, y0, a);
      s.tri(near, at(r0, y0, b), far, na, nb, nb).tri(near, far, at(r1, y1, a), na, nb, na);
    }
  }
  return s;
}
/** 角を落とした円柱 */
export const cyl = (r: number, y0: number, y1: number, seg = 48, c = Math.min(0.5, r * 0.15)): Shape =>
  lathe(
    [
      [0, y0],
      [r - c, y0],
      [r, y0 + c],
      [r, y1 - c],
      [r - c, y1],
      [0, y1],
    ],
    seg,
  );
/** X 軸に沿う円柱 */
export const rod = (x0: number, x1: number, y: number, z: number, r: number): Shape =>
  new Shape().add(cyl(r, 0, x1 - x0, 24), mul(move(x0, y, z), rotZ(-Math.PI / 2)));

/** 中心から見渡せる輪郭 [x, z] を y0 から y1 まで伸ばし、上の角を c だけ落とす */
export function prism(ps: readonly P2[], y0: number, y1: number, c = 0.5): Shape {
  const s = new Shape(),
    n = ps.length,
    mid: P2 = [ps.reduce((a, p) => a + p[0], 0) / n, ps.reduce((a, p) => a + p[1], 0) / n];
  /** 辺 a→b の外向きの法線 */
  const out = (a: P2, b: P2): P2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / l,
      nz = (a[0] - b[0]) / l,
      sign = nx * ((a[0] + b[0]) / 2 - mid[0]) + nz * ((a[1] + b[1]) / 2 - mid[1]) < 0 ? -1 : 1;
    return [nx * sign, nz * sign];
  };
  const side = ps.map((p, i) => out(p, ps[(i + 1) % n])),
    top = ps.map((p, i): P2 => {
      const a = side[(i + n - 1) % n],
        b = side[i],
        x = a[0] + b[0],
        z = a[1] + b[1],
        l = Math.hypot(x, z) || 1;
      return [p[0] - (x / l) * c, p[1] - (z / l) * c];
    });
  ps.forEach((a, i) => {
    const j = (i + 1) % n,
      b = ps[j],
      [nx, nz] = side[i];
    s.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1 - c, b[1]], [a[0], y1 - c, a[1]], [nx, 0, nz])
      .quad(
        [a[0], y1 - c, a[1]],
        [b[0], y1 - c, b[1]],
        [top[j][0], y1, top[j][1]],
        [top[i][0], y1, top[i][1]],
        unit([nx, 1, nz]),
      )
      .tri([mid[0], y1, mid[1]], [top[i][0], y1, top[i][1]], [top[j][0], y1, top[j][1]], [0, 1, 0])
      .tri([mid[0], y0, mid[1]], [a[0], y0, a[1]], [b[0], y0, b[1]], [0, -1, 0]);
  });
  return s;
}
/** 角の丸い板。x・y・z は [小さい端, 大きい端]、r は角の丸み、c は上の角を落とす量 */
export function slab(x: P2, y: P2, z: P2, r = 1, c = 0.4): Shape {
  const ps: P2[] = [],
    corners = [
      [x[1] - r, z[1] - r],
      [x[0] + r, z[1] - r],
      [x[0] + r, z[0] + r],
      [x[1] - r, z[0] + r],
    ];
  corners.forEach(([cx, cz], q) => {
    for (let i = 0; i <= 6; i++) {
      const t = ((q + i / 6) * Math.PI) / 2;
      ps.push([cx + r * Math.cos(t), cz + r * Math.sin(t)]);
    }
  });
  return prism(ps, y[0], y[1], c);
}
/** 歯の輪郭。[歯の並ぶ向きの位置（歯 1 つ分を 1 とする）, 基準の線からの高さ（モジュールの倍数）] */
const TOOTH: readonly P2[] = [
  [-0.27, -1.15],
  [-0.15, 0],
  [-0.08, 0.9],
  [0.08, 0.9],
  [0.15, 0],
  [0.27, -1.15],
];
/** Y 軸のまわりの歯車。n は歯の数、m はモジュール */
export function gear(n: number, m: number, y0: number, y1: number): Shape {
  const ps: P2[] = [];
  for (let i = 0; i < n; i++)
    for (const [u, h] of TOOTH) {
      const a = ((i + u) / n) * TAU,
        r = (n / 2 + h) * m;
      ps.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  return prism(ps, y0, y1, 0.15);
}
/** X 軸に沿って並ぶ歯。基準の線の Z は z、歯は奥から手前へ向く */
export function rackTeeth(count: number, m: number, y0: number, y1: number, z: number): Shape {
  const s = new Shape(),
    pitch = Math.PI * m,
    tooth = prism(
      TOOTH.map(([u, h]): P2 => [u * pitch, z + h * m]),
      y0,
      y1,
      0.12,
    );
  for (let i = 0; i < count; i++) s.add(tooth, move((i - (count - 1) / 2) * pitch, 0, 0));
  return s;
}
/** 点の列に沿う、上下の幅 2h の薄い板 */
export function ribbon(ps: readonly V3[], h: number): Shape {
  const s = new Shape(),
    at = ([x, y, z]: V3, k: number): V3 => [x, y + h * k, z];
  for (let i = 0; i + 1 < ps.length; i++) s.quad(at(ps[i], -1), at(ps[i + 1], -1), at(ps[i + 1], 1), at(ps[i], 1));
  return s;
}
