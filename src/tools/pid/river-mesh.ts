/** 川の絵に置く物の立体（ボート・ブイ・桟橋）。単位は CSS の px で、x が右、y が上、z が手前。原点は水面 */
import { PAINT, rgb } from './river-scene';

type V3 = readonly [number, number, number];

/** 三角形の並び。1 頂点は位置・法線・色の 9 つの数 */
export class Mesh {
  readonly data: number[] = [];

  /** 法線は、内側の点 inn から離れる向きにする */
  tri(a: V3, b: V3, c: V3, col: V3, inn: V3): void {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-9) return;
    const s = (n[0] * (a[0] - inn[0]) + n[1] * (a[1] - inn[1]) + n[2] * (a[2] - inn[2]) < 0 ? -1 : 1) / l;
    for (const p of [a, b, c]) this.data.push(...p, n[0] * s, n[1] * s, n[2] * s, ...col);
  }

  quad(a: V3, b: V3, c: V3, d: V3, col: V3, inn: V3): void {
    this.tri(a, b, c, col, inn);
    this.tri(a, c, d, col, inn);
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: V3): void {
    const m: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
      p = (i: number): V3 => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const [a, b, c, d] of [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 3, 7, 5],
    ])
      this.quad(p(a), p(b), p(c), p(d), col, m);
  }

  /** 縦の回転体。prof は [半径, 高さ] を下から並べ、cols はその間の色 */
  lathe(x: number, z: number, prof: readonly (readonly [number, number])[], cols: readonly V3[], n = 18): void {
    const at = (i: number, k: number): V3 => {
      const t = (i / n) * 2 * Math.PI;
      return [x + prof[k][0] * Math.cos(t), prof[k][1], z + prof[k][0] * Math.sin(t)];
    };
    for (let k = 0; k + 1 < prof.length; k++) {
      const inn: V3 = [x, (prof[k][1] + prof[k + 1][1]) / 2 - (prof[k + 1][1] === prof[k][1] ? 5 : 0), z];
      for (let i = 0; i < n; i++) this.quad(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), cols[k], inn);
    }
  }
}

const HULL = rgb(PAINT.hull),
  STRIPE = rgb(PAINT.stripe),
  WOOD = rgb(PAINT.wood),
  WOOD2 = rgb(PAINT.woodDark),
  FLOOR = rgb(PAINT.floor),
  MOTOR = rgb(PAINT.motor),
  MOTOR2 = rgb(PAINT.motorLight);

/** 船外機つきの木の小舟。船首は右 */
export function boatMesh(): Mesh {
  const m = new Mesh(),
    N = 16,
    X0 = -24,
    LEN = 54;
  /* t: 船尾 0〜船首 1。半幅・縁の高さ・船底の深さ */
  const beam = (t: number) => 10.2 * (0.86 + 0.5 * t - 0.55 * t * t) * Math.sqrt(Math.max(0, 1 - t ** 5.5)),
    sheer = (t: number) => 6 + 3 * t ** 2.6,
    keel = (t: number) => -4.5 + 6 * t ** 4;
  const ring = (t: number, s: number): V3[] => {
    const x = X0 + LEN * t,
      b = beam(t),
      h = sheer(t);
    return [
      [x, h, s * b],
      [x, h - 2.4, s * b * 0.97],
      [x, 0.4 + 1.5 * t ** 3, s * b * 0.8],
      [x, keel(t), 0],
      [x, h, s * Math.max(0, b - 1.7)],
      [x, 2, s * Math.max(0, b * 0.74 - 1)],
      [x, 1.6, 0],
    ];
  };
  for (let i = 0; i < N; i++)
    for (const s of [-1, 1]) {
      const t0 = i / N,
        t1 = (i + 1) / N,
        a = ring(t0, s),
        b = ring(t1, s),
        xm = X0 + (LEN * (t0 + t1)) / 2,
        inn: V3 = [xm, 4, 0],
        out: V3 = [xm, 4, s * 90];
      m.quad(a[0], b[0], b[1], a[1], STRIPE, inn);
      m.quad(a[1], b[1], b[2], a[2], HULL, inn);
      m.quad(a[2], b[2], b[3], a[3], HULL, inn);
      m.quad(a[0], b[0], b[4], a[4], HULL, [xm, -50, 0]);
      if (t0 < 0.8) {
        m.quad(a[4], b[4], b[5], a[5], WOOD2, out);
        m.quad(a[5], b[5], b[6], a[6], FLOOR, [xm, -50, 0]);
      } else m.quad(a[4], b[4], [b[4][0], b[4][1] + 0.6, 0], [a[4][0], a[4][1] + 0.6, 0], WOOD, [xm, -50, 0]);
    }
  /* 船尾の板・前の甲板の縁 */
  const r = ring(0, 1),
    q = ring(0, -1);
  m.quad(r[0], q[0], q[2], r[2], WOOD, [0, 3, 0]);
  m.tri(r[2], q[2], r[3], HULL, [0, 3, 0]);
  m.quad(r[4], q[4], q[5], r[5], WOOD2, [-60, 3, 0]);
  const d = ring(0.8125, 1);
  m.quad(d[4], [d[4][0], d[4][1], -d[4][2]], [d[5][0], d[5][1], -d[5][2]], d[5], WOOD2, [60, 3, 0]);
  /* 腰掛け */
  for (const t of [0.24, 0.55]) {
    const x = X0 + LEN * t,
      w = beam(t) - 1.8;
    m.box(x - 2.6, x + 2.6, 4, 5, -w, w, WOOD);
  }
  /* 船外機: 覆い・脚・舵の柄・プロペラ */
  m.box(-31.5, -25, 5, 9, -3, 3, MOTOR);
  m.box(-30.6, -25.8, 9, 11.2, -2.5, 2.5, MOTOR2);
  m.box(-26, -23.4, 3, 7, -2.2, 2.2, MOTOR);
  m.box(-25, -16, 7.6, 8.6, -0.6, 0.6, MOTOR);
  m.box(-29.4, -26.8, -10, 5, -1, 1, MOTOR);
  m.box(-31.5, -26, -9.5, -7, -1.3, 1.3, MOTOR2);
  m.box(-32.6, -31.2, -12, -4.6, -1, 1, MOTOR2);
  m.box(-32.6, -31.2, -9.3, -7.3, -3.8, 3.8, MOTOR2);
  return m;
}

/** 目標のブイ。赤い浮きに白い線、上に短い柱 */
export function buoyMesh(): Mesh {
  const m = new Mesh(),
    red = rgb(PAINT.buoy),
    white = rgb(PAINT.buoyWhite),
    grey = rgb(PAINT.buoyTop);
  m.lathe(
    0,
    0,
    [
      [0, -6],
      [5.5, -5],
      [8, -1],
      [8, 1.8],
      [7.7, 4],
      [6.2, 6.6],
      [3, 8.6],
      [1.5, 9],
      [1.4, 11.5],
      [0, 12],
    ],
    [red, red, red, red, white, red, red, grey, grey],
  );
  return m;
}

/** 向こう岸から出る桟橋。先は原点で、奥へ len 伸びる */
export function pierMesh(len: number): Mesh {
  const m = new Mesh(),
    W = 9;
  for (let z = 0, i = 0; z < len; z += 4, i++) {
    const k = 0.96 + 0.08 * ((i * 0.618) % 1);
    m.box(-W, W, 7, 8.4, -z - 3.8, -z, [WOOD[0] * k, WOOD[1] * k, WOOD[2] * k]);
  }
  for (const s of [-1, 1]) {
    m.box(s * W - 0.8, s * W + 0.8, 5.4, 7, -len, 0, WOOD2);
    for (let z = 1.5; z < len; z += 46)
      m.lathe(
        s * (W + 0.6),
        -z,
        [
          [1.7, -14],
          [1.7, 9.6],
          [0, 10],
        ],
        [WOOD2, WOOD],
        10,
      );
  }
  return m;
}
