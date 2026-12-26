/** 架空の街。右が +x、上が +y、通りの奥が −z。長さはメートル */
import {
  add,
  cross,
  FLAT,
  FLATS,
  GLASS,
  GLOW,
  HOUSE,
  LEAF,
  lerp3,
  Mesh,
  mul,
  norm,
  OFFICE,
  PAINT,
  rng,
  SHOP,
  type V3,
} from './mesh';

export interface Block {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
  /** 見た目だけで、電波を遮る計算に入れない遠くの建物 */
  far?: boolean;
}
/** 街灯の間隔と、通りの中心からの距離 */
export const LAMP = { gap: 24, x: 8.2, y: 7.4 };
/** 歩ける範囲の奥と手前 */
const WALK = { z0: -165, z1: 30 };

export interface Town {
  mesh: Mesh;
  tree: Mesh;
  trees: V3[];
  blocks: Block[];
}

/** 点 o から向き d へ進んで、最初に建物に当たる距離。当たらなければ Infinity */
export function hit(blocks: readonly Block[], o: V3, d: V3): number {
  let best = Number.POSITIVE_INFINITY;
  for (const b of blocks) {
    if (b.far) continue;
    let a = 0,
      c = best;
    for (const [p, v, lo, hi] of [
      [o[0], d[0], b.x0, b.x1],
      [o[1], d[1], 0, b.h],
      [o[2], d[2], b.z0, b.z1],
    ]) {
      if (Math.abs(v) < 1e-9) {
        if (p < lo || p > hi) c = -1;
        continue;
      }
      const t0 = (lo - p) / v,
        t1 = (hi - p) / v;
      a = Math.max(a, Math.min(t0, t1));
      c = Math.min(c, Math.max(t0, t1));
    }
    if (a < c && a > 0.01) best = a;
  }
  return best;
}
/** 道の端の車。[左右, 前後, 向き, 色] */
const CARS: [number, number, number, V3][] = [
  [-5.6, -14, 1, [0.5, 0.51, 0.53]],
  [-5.6, -21, 1, [0.08, 0.1, 0.14]],
  [5.6, -8, -1, [0.45, 0.07, 0.06]],
  [5.6, 4, -1, [0.6, 0.6, 0.58]],
  [-5.6, -58, 1, [0.13, 0.2, 0.3]],
  [5.6, -66, -1, [0.55, 0.56, 0.58]],
  [5.6, -74, -1, [0.05, 0.05, 0.06]],
  [-5.6, -96, 1, [0.6, 0.6, 0.6]],
  [-5.6, -118, 1, [0.32, 0.31, 0.28]],
  [5.6, -112, -1, [0.1, 0.12, 0.13]],
];
/** 歩ける所へ寄せる */
export function walkable(blocks: readonly Block[], x: number, z: number): [number, number] {
  z = Math.max(WALK.z0, Math.min(WALK.z1, z));
  x = Math.max(z > -36 ? -56 : -11.2, Math.min(11.2, x));
  for (const b of blocks) {
    if (b.far || x < b.x0 - 0.8 || x > b.x1 + 0.8 || z < b.z0 - 0.8 || z > b.z1 + 0.8) continue;
    const to = [x - b.x0 + 0.8, b.x1 + 0.8 - x, z - b.z0 + 0.8, b.z1 + 0.8 - z],
      k = to.indexOf(Math.min(...to));
    if (k === 0) x = b.x0 - 0.8;
    else if (k === 1) x = b.x1 + 0.8;
    else if (k === 2) z = b.z0 - 0.8;
    else z = b.z1 + 0.8;
  }
  for (const [cx, cz] of CARS) if (Math.abs(x - cx) < 1.4 && Math.abs(z - cz) < 2.7) x = cx + (x < cx ? -1.4 : 1.4);
  return [x, z];
}

/* 向きのそろった、半球の光線 */
const RAYS: V3[] = (() => {
  const out: V3[] = [];
  for (let k = 0; k < 20; k++) {
    const r = Math.sqrt((k + 0.5) / 20),
      a = k * 2.3999632;
    out.push([r * Math.cos(a), Math.sqrt(1 - r * r), r * Math.sin(a)]);
  }
  return out;
})();
/** 頂点から空がどれだけ見えるかを、頂点の色へ掛ける */
function shade(m: Mesh, blocks: readonly Block[], from: number): void {
  for (let k = from; k < m.v.length; k += 12) {
    if (m.v[k + 11] === GLOW) continue;
    const n: V3 = [m.v[k + 3], m.v[k + 4], m.v[k + 5]],
      p: V3 = [m.v[k] + n[0] * 0.15, m.v[k + 1] + n[1] * 0.15 + 0.02, m.v[k + 2] + n[2] * 0.15],
      x = norm(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)),
      y = cross(n, x),
      near = blocks.filter(
        (b) => !b.far && b.x0 < p[0] + 70 && b.x1 > p[0] - 70 && b.z0 < p[2] + 70 && b.z1 > p[2] - 70,
      );
    let open = 0;
    for (const r of RAYS) {
      const d = add(add(mul(x, r[0]), mul(n, r[1])), mul(y, r[2]));
      if (d[1] < -0.02) open += 0.35;
      else if (hit(near, p, d) === Number.POSITIVE_INFINITY) open++;
      else open += 0.16;
    }
    const g = 0.12 + (0.88 * open) / RAYS.length;
    for (let j = 8; j < 11; j++) m.v[k + j] *= g;
  }
}

const WALLS: V3[] = [
  [0.46, 0.43, 0.39],
  [0.36, 0.33, 0.31],
  [0.52, 0.5, 0.47],
  [0.3, 0.31, 0.34],
  [0.42, 0.33, 0.27],
  [0.56, 0.52, 0.45],
];

/** 建物 1 つ。1 階は店、上は窓の並ぶ面 */
function building(m: Mesh, b: Block, style: number, wall: V3, seed: number, shop = true): void {
  const base = shop ? 4.6 : 0,
    r = rng(seed * 91 + 5),
    side = (n: V3, o: V3, w: number, y0: number, y1: number, mat: number, col: V3, out = 0): void => {
      const a = mul(cross([0, 1, 0], n), w);
      m.use({ m: mat, c: col }).patch(add(o, add([0, y0, 0], mul(n, out))), a, [0, y1 - y0, 0], b.far ? 60 : 5, [
        seed * 60,
        y0 - base,
      ]);
    },
    W = b.x1 - b.x0,
    D = b.z1 - b.z0,
    faces: [V3, V3, number][] = [
      [[0, 0, 1], [b.x0, 0, b.z1], W],
      [[1, 0, 0], [b.x1, 0, b.z1], D],
      [[0, 0, -1], [b.x1, 0, b.z0], W],
      [[-1, 0, 0], [b.x0, 0, b.z0], D],
    ];
  for (const [n, o, w] of faces) {
    side(n, o, w, base, b.h, style, wall);
    if (shop) {
      side(n, o, w, 0, base, SHOP, wall);
      /* 1 階の上のひさし */
      const t = cross([0, 1, 0], n);
      m.use({ m: FLAT, c: mul(wall, 0.7) }).box(
        add(o, add(mul(t, w / 2), add([0, base, 0], mul(n, 0.35)))),
        [w / 2, 0.14, 0.35],
        [t, [0, 1, 0], n],
        5,
      );
    }
  }
  /* 屋上: 縁と設備 */
  m.use({ m: FLAT, c: mul(wall, 0.62) }).patch([b.x0, b.h, b.z1], [W, 0, 0], [0, 0, -D], b.far ? 60 : 6);
  if (b.far) return;
  for (const [n, o, w] of faces) {
    const t = cross([0, 1, 0], n);
    m.use({ m: FLAT, c: mul(wall, 0.9) }).box(
      add(o, add(mul(t, w / 2), [0, b.h + 0.45, 0])),
      [w / 2 + 0.1, 0.5, 0.14],
      [t, [0, 1, 0], n],
      8,
    );
  }
  for (let k = 0; k < 3; k++) {
    const w = 1.5 + r() * W * 0.16,
      d = 1.5 + r() * D * 0.16,
      h = 1 + r() * 2.2;
    m.use({ m: FLAT, c: [0.36, 0.37, 0.38] }).box(
      [b.x0 + W * (0.25 + r() * 0.5), b.h + h, b.z0 + D * (0.25 + r() * 0.5)],
      [w, h, d],
      undefined,
      6,
    );
  }
}

function car(m: Mesh, x: number, z: number, dir: number, col: V3): void {
  /* 横から見た形 [前後, 高さ]。+ が前 */
  const low: [number, number][] = [
      [-2.15, 0.32],
      [-2.2, 0.72],
      [-2.02, 0.95],
      [-1.35, 1.0],
      [0.75, 0.98],
      [1.75, 0.84],
      [2.14, 0.66],
      [2.18, 0.34],
    ],
    top: [number, number][] = [
      [-1.72, 0.98],
      [-1.15, 1.4],
      [-0.2, 1.47],
      [0.35, 1.42],
      [1.12, 0.96],
    ],
    q = (f: number, y: number, s: number, w: number): V3 => [x + s * w * dir, y, z - f * dir],
    skin = (p: [number, number][], w0: number, w1: number, mat: number, c: V3): void => {
      const y0 = Math.min(...p.map((v) => v[1])),
        y1 = Math.max(...p.map((v) => v[1])),
        w = (y: number): number => w0 + ((w1 - w0) * (y - y0)) / (y1 - y0);
      m.use({ m: mat, c });
      for (let k = 1; k < p.length; k++) {
        const [a, b] = [p[k - 1], p[k]],
          A = q(a[0], a[1], -1, w(a[1])),
          B = q(b[0], b[1], -1, w(b[1])),
          C = q(b[0], b[1], 1, w(b[1])),
          E = q(a[0], a[1], 1, w(a[1]));
        m.face([A, B, C, E], [0, (a[1] + b[1]) / 2 - (y0 + y1) / 2, (-dir * (a[0] + b[0])) / 4]);
      }
      for (const s of [-1, 1]) {
        const mid: V3 = q((p[0][0] + p[p.length - 1][0]) / 2, y0, s, w(y0));
        for (let k = 1; k < p.length; k++)
          m.face(
            [mid, q(p[k - 1][0], p[k - 1][1], s, w(p[k - 1][1])), q(p[k][0], p[k][1], s, w(p[k][1]))],
            [s * dir, 0, 0],
          );
      }
    };
  skin(low, 0.9, 0.86, PAINT, col);
  skin(top, 0.8, 0.62, GLASS, [0.05, 0.06, 0.07]);
  /* 屋根 */
  m.use({ m: PAINT, c: col });
  m.face(
    [q(-1.1, 1.425, -1, 0.63), q(0.36, 1.45, -1, 0.63), q(0.36, 1.45, 1, 0.63), q(-1.1, 1.425, 1, 0.63)],
    [0, 1, 0],
  );
  for (const f of [-1.32, 1.35])
    for (const s of [-1, 1]) {
      m.use({ m: FLAT, c: [0.03, 0.03, 0.032] }).rod(q(f, 0.32, s, 0.68), q(f, 0.32, s, 0.92), 0.32, 0.32, 18);
      m.use({ m: FLAT, c: [0.4, 0.41, 0.43] }).rod(q(f, 0.32, s, 0.9), q(f, 0.32, s, 0.93), 0.2, 0.2, 12);
    }
  for (const s of [-1, 1]) {
    m.use({ m: GLOW, c: [0.5, 0.03, 0.02] }).box(q(-2.17, 0.74, s, 0.66), [0.16, 0.06, 0.03], undefined, 1);
    m.use({ m: FLAT, c: [0.75, 0.78, 0.8] }).box(q(2.13, 0.68, s, 0.62), [0.18, 0.06, 0.03], undefined, 1);
  }
}

function branch(
  m: Mesh,
  r: () => number,
  p: V3,
  d: V3,
  L: number,
  rad: number,
  depth: number,
  tip: (p: V3) => void,
): void {
  let a = p,
    dir = norm(d),
    R = rad;
  for (let k = 0; k < 3; k++) {
    dir = norm(add(dir, [(r() - 0.5) * 0.35, 0.16 * (0.5 + r()), (r() - 0.5) * 0.35]));
    const b = add(a, mul(dir, L / 3)),
      R2 = R * 0.84;
    m.rod(a, b, R, R2, depth > 2 ? 6 : 4, 1, false);
    a = b;
    R = R2;
    if (depth <= 2) tip(a);
    if (depth > 1 && k >= 1) {
      const t = r() * 6.28,
        x = norm(cross(dir, [0.3, 1, 0.2])),
        y = cross(dir, x);
      branch(
        m,
        r,
        a,
        add(mul(dir, 0.6), add(mul(x, Math.cos(t) * 0.8), mul(y, Math.sin(t) * 0.8))),
        L * (0.62 + r() * 0.2),
        R * 0.62,
        depth - 1,
        tip,
      );
    }
  }
}
function treeMesh(): Mesh {
  const m = new Mesh(),
    r = rng(12),
    tips: V3[] = [],
    top: V3 = [0.1, 3.3, 0.05];
  m.use({ t: 'bark' }).rod([0, -0.1, 0], top, 0.17, 0.11, 10, 5, false);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05 + r() * 0.5;
    branch(
      m,
      r,
      lerp3([0, 0, 0], top, 0.8 + 0.2 * (k / 5)),
      [Math.cos(a), 0.9 + r() * 0.6, Math.sin(a)],
      2.7,
      0.075,
      3,
      (p) => tips.push(p),
    );
  }
  const c = mul(
    tips.reduce((s, p) => add(s, p), [0, 0, 0] as V3),
    1 / tips.length,
  );
  for (let k = 0; k < 2600; k++) {
    const t = tips[Math.floor(r() * tips.length)],
      p = add(t, [(r() - 0.5) * 1.1, (r() - 0.5) * 0.8, (r() - 0.5) * 1.1]),
      g = r(),
      /* 外側ほど空が見える */
      out = Math.min(1, Math.hypot(p[0] - c[0], (p[1] - c[1]) * 1.3, p[2] - c[2]) / 2.6),
      k2 = 0.3 + 0.7 * out * (0.65 + 0.35 * Math.min(1, Math.max(0, (p[1] - 2.6) / 4)));
    m.use({ m: LEAF, c: [(0.1 + g * 0.1) * k2, (0.2 + g * 0.13) * k2, (0.05 + g * 0.03) * k2] });
    const a = r() * 6.28;
    m.leaf(
      p,
      [Math.cos(a), -0.25 - r() * 0.5, Math.sin(a)],
      [(r() - 0.5) * 0.9, 1, (r() - 0.5) * 0.9],
      0.26 * (0.7 + r() * 0.6),
    );
  }
  return m;
}

export function buildTown(): Town {
  const m = new Mesh(),
    r = rng(2),
    blocks: Block[] = [],
    put = (b: Block, style: number, wall: V3, shop = true): void => {
      blocks.push(b);
      m.use({});
      building(m, b, style, wall, blocks.length, shop);
    },
    W = (): V3 => WALLS[Math.floor(r() * WALLS.length)];

  /* 右の低い並び（広場の向かい） */
  for (let z = 44, k = 0; z > -30; k++) {
    const w = [13, 17, 12, 15, 11][k % 5];
    put(
      { x0: 12, x1: 27, z0: Math.max(z - w, -34), z1: z - 0.4, h: [10.6, 8.2, 11, 9.4, 11.4][k % 5] },
      [HOUSE, FLATS, HOUSE, OFFICE, HOUSE][k % 5],
      W(),
    );
    z -= w;
  }
  put({ x0: 32, x1: 52, z0: -30, z1: 6, h: 17 }, FLATS, WALLS[2], false);
  put({ x0: 32, x1: 54, z0: 10, z1: 44, h: 14 }, HOUSE, WALLS[4], false);
  /* 広場の奥 */
  put({ x0: -38, x1: -12, z0: -66, z1: -40, h: 50 }, OFFICE, [0.3, 0.33, 0.36]);
  put({ x0: -66, x1: -39, z0: -60, z1: -40, h: 14 }, HOUSE, WALLS[5]);
  put({ x0: -84, x1: -62, z0: -36, z1: -6, h: 13 }, FLATS, WALLS[0]);
  put({ x0: -84, x1: -62, z0: -4, z1: 40, h: 11 }, HOUSE, WALLS[2]);
  /* ビルの谷間 */
  for (let z = -68, k = 0; z > -205; k++) {
    const w = [25, 21, 29, 23, 27][k % 5];
    put(
      { x0: -37, x1: -12, z0: z - w, z1: z - 1, h: [62, 48, 78, 54, 70][k % 5] },
      [HOUSE, OFFICE, OFFICE, FLATS, HOUSE][k % 5],
      W(),
    );
    z -= w;
  }
  for (let z = -38, k = 0; z > -205; k++) {
    const w = [27, 22, 25, 30, 21][k % 5];
    put(
      { x0: 12, x1: 38, z0: z - w, z1: z - 1, h: [58, 82, 46, 66, 90][k % 5] },
      [OFFICE, HOUSE, OFFICE, OFFICE, FLATS][k % 5],
      W(),
    );
    z -= w;
  }
  /* 遠くの建物 */
  for (let k = 0; k < 90; k++) {
    const x = (r() - 0.5) * 760,
      z = 60 - r() * 620,
      w = 16 + r() * 24,
      d = 16 + r() * 24,
      clear = Math.abs(x) < (z > -230 ? 58 : 24) + w / 2 || (x < 0 && x > -100 && z > -70);
    if (clear) continue;
    const out = Math.hypot(x, z);
    put(
      {
        x0: x - w / 2,
        x1: x + w / 2,
        z0: z - d / 2,
        z1: z + d / 2,
        h: 10 + r() * r() * (out > 200 ? 85 : 34),
        far: true,
      },
      [OFFICE, HOUSE, FLATS][k % 3],
      W(),
      false,
    );
  }

  /* 地面 */
  m.use({ t: 'asphalt', c: [0.62, 0.63, 0.66] });
  for (let z = 60; z > -260; z -= 40) m.patch([-7, 0, z], [14, 0, 0], [0, 0, -40], 2);
  m.use({ m: FLAT, c: [0.16, 0.165, 0.17] }).patch([-420, -0.06, 260], [840, 0, 0], [0, 0, -900], 40);
  m.use({ t: 'pave', c: [0.86, 0.84, 0.8] });
  for (let z = 60; z > -260; z -= 40) m.patch([7.2, 0.14, z], [5, 0, 0], [0, 0, -40], 2);
  for (let z = -36; z > -260; z -= 40) m.patch([-12.2, 0.14, z], [5, 0, 0], [0, 0, -40], 2);
  m.patch([-62, 0.14, 60], [54.8, 0, 0], [0, 0, -100], 2.5);
  m.use({ t: 'conc', c: [0.8, 0.8, 0.78] });
  for (const x of [-7.1, 7.1]) m.box([x, 0.07, -100], [0.1, 0.09, 160], undefined, 6);
  /* 広場の芝と縁石 */
  for (const [x0, x1, z0, z1] of [
    [-56, -33, -32, -10],
    [-56, -33, 2, 26],
    [-28, -16, -32, -16],
  ]) {
    m.use({ t: 'conc', c: [0.9, 0.88, 0.84] });
    for (const [cx, cz, hx, hz] of [
      [(x0 + x1) / 2, z0, (x1 - x0) / 2 + 0.2, 0.2],
      [(x0 + x1) / 2, z1, (x1 - x0) / 2 + 0.2, 0.2],
      [x0, (z0 + z1) / 2, 0.2, (z1 - z0) / 2],
      [x1, (z0 + z1) / 2, 0.2, (z1 - z0) / 2],
    ])
      m.box([cx, 0.3, cz], [hx, 0.18, hz], undefined, 3);
    m.use({ t: 'grass', c: [0.62, 0.74, 0.5] }).patch([x0, 0.4, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], 2.5);
  }
  /* 車線と横断歩道 */
  m.use({ m: FLAT, c: [0.72, 0.72, 0.7] });
  for (let z = 56; z > -250; z -= 9) {
    if (z < -28 && z > -42) continue;
    for (const x of [-3.5, 3.5]) m.patch([x - 0.07, 0.015, z], [0.14, 0, 0], [0, 0, -5], 6);
  }
  for (const x of [-0.16, 0.06])
    m.patch([x, 0.015, 60], [0.1, 0, 0], [0, 0, -88], 8).patch([x, 0.015, -42], [0.1, 0, 0], [0, 0, -210], 8);
  for (let x = -6.6; x < 6.6; x += 0.9) m.patch([x, 0.016, -31], [0.45, 0, 0], [0, 0, -4], 5);
  for (const [z, x] of [
    [-29.5, -7],
    [-36.5, 0],
  ])
    m.patch([x, 0.016, z], [7, 0, 0], [0, 0, -0.4], 8);
  shade(m, blocks, 0);

  /* 街灯 */
  for (let z = 48; z > -250; z -= LAMP.gap)
    for (const e of [-1, 1]) {
      const x = e * LAMP.x;
      m.use({ m: FLAT, c: [0.1, 0.105, 0.11] });
      m.rod([x, 0.1, z], [x, LAMP.y + 0.5, z], 0.075, 0.05, 8);
      m.rod([x, LAMP.y + 0.42, z], [x - e * 1.5, LAMP.y + 0.62, z], 0.04, 0.035, 6);
      m.box([x - e * 1.7, LAMP.y + 0.62, z], [0.42, 0.05, 0.14], undefined, 1);
      m.use({ m: GLOW, c: [2.6, 2.25, 1.75] }).box([x - e * 1.75, LAMP.y + 0.55, z], [0.32, 0.02, 0.1], undefined, 1);
    }
  for (const [x, z, d, c] of CARS) car(m, x, z, d, c);
  /* 広場のベンチ */
  for (const [x, z] of [
    [-24, -4],
    [-24, 8],
    [-46, -5],
  ]) {
    m.use({ m: FLAT, c: [0.3, 0.2, 0.12] })
      .box([x, 0.58, z], [0.95, 0.04, 0.22], undefined, 2)
      .box([x, 0.92, z + 0.25], [0.95, 0.16, 0.03], undefined, 2);
    m.use({ m: FLAT, c: [0.07, 0.07, 0.08] });
    for (const e of [-0.75, 0.75]) m.box([x + e, 0.35, z], [0.03, 0.22, 0.2], undefined, 2);
  }
  const trees: V3[] = [];
  for (let z = 36; z > -190; z -= LAMP.gap)
    for (const x of [-8.4, 8.4]) if (Math.abs(z + 33) > 8 && !(x < 0 && z > -2)) trees.push([x, 0.1, z]);
  for (const [x, z] of [
    [-50, -26],
    [-39, -15],
    [-22, -26],
    [-52, 8],
    [-38, 20],
    [-46, -22],
    [-20, -20],
  ])
    trees.push([x, 0.35, z]);
  return { mesh: m, tree: treeMesh(), trees, blocks };
}
