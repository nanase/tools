/**
 * 手の形。骨に沿った丸い棒を滑らかにつないだ距離の関数を作り、その表面を三角形にする。
 * 座標は mm。−z が指先（アンテナの側）、+y が手の甲、+x が小指の側（右手）
 */
import { type P3, Solid } from './solid';

type Bone = readonly [P3, P3, number, number];
/** 太さの変わる丸い棒までの距離 */
function cone(p: P3, [a, b, r1, r2]: Bone): number {
  const bx = b[0] - a[0],
    by = b[1] - a[1],
    bz = b[2] - a[2],
    px = p[0] - a[0],
    py = p[1] - a[1],
    pz = p[2] - a[2],
    k = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return Math.hypot(px - bx * k, py - by * k, pz - bz * k) - (r1 + (r2 - r1) * k);
}
const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
/** 指。付け根から、3 つの節を下へ曲げながら伸ばす */
function finger(
  root: P3,
  len: readonly [number, number, number],
  r: number,
  side: number,
  curl: readonly [number, number, number],
): Bone[] {
  const out: Bone[] = [];
  let p = root,
    a = 0,
    q = r;
  for (let i = 0; i < 3; i++) {
    a += curl[i];
    const n: P3 = [
      p[0] + Math.sin(side) * len[i],
      p[1] - Math.sin(a) * len[i] * Math.cos(side),
      p[2] - Math.cos(a) * len[i] * Math.cos(side),
    ];
    out.push([p, n, q, q * 0.9]);
    p = n;
    q *= 0.9;
  }
  return out;
}
export type Pose = 'pitch' | 'volume';
/** 手首の位置。腕はここから +z へまっすぐ伸びる */
const WRIST = 52;
/**
 * 手首から先の向き。roll は手のひらを内へ向ける回り、bend は手首を曲げて指先を下げる角 [rad]。
 * 右手は手のひらを半ば内へ向けて前腕ごと上げ、左手は手首を高くして指先を輪へ下げる
 */
const SET = { pitch: { roll: 0.75, bend: 0.5 }, volume: { roll: 0, bend: 0.42 } };
/** 手だけの座標から、腕の座標へ */
function turn(pose: Pose): (p: P3) => P3 {
  const { roll, bend } = SET[pose],
    cr = Math.cos(roll),
    sr = Math.sin(roll),
    cb = Math.cos(bend),
    sb = Math.sin(bend);
  return ([x, y, z]) => {
    const a = x * cr + y * sr,
      b = -x * sr + y * cr,
      c = z - WRIST;
    return [a, b * cb + c * sb, -b * sb + c * cb + WRIST];
  };
}
function bones(pose: Pose): { fingers: Bone[][]; palm: Bone[]; thumb: Bone[]; arm: Bone[] } {
  const to = turn(pose),
    at = (g: readonly Bone[]): Bone[] => g.map(([a, b, r1, r2]): Bone => [to(a), to(b), r1, r2]);
  const fingers =
    pose === 'pitch'
      ? [
          /* 人差し指は深く曲げ、親指の先と合わせる */
          finger([-30, 4, -44], [45, 27, 20], 9, -0.05, [0.66, 1.28, 0.62]),
          finger([-10, 7, -48], [48, 30, 21], 9.2, 0, [0.42, 0.92, 0.55]),
          finger([11, 5, -45], [45, 28, 20], 8.7, 0.07, [0.28, 0.76, 0.48]),
          finger([29, 0, -37], [36, 21, 18], 7.6, 0.16, [0.16, 0.6, 0.42]),
        ]
      : [
          finger([-30, 4, -44], [45, 27, 20], 9, -0.12, [0.34, 0.3, 0.2]),
          finger([-10, 7, -48], [48, 30, 21], 9.2, -0.02, [0.44, 0.34, 0.22]),
          finger([11, 5, -45], [45, 28, 20], 8.7, 0.07, [0.5, 0.38, 0.24]),
          finger([29, 0, -37], [36, 21, 18], 7.6, 0.18, [0.46, 0.38, 0.24]),
        ];
  return {
    fingers: fingers.map(at),
    palm: at([
      [[-28, 1, -42], [-15, 0, 42], 12, 13.5],
      [[-10, 3, -46], [-5, 1, 44], 12.5, 13.5],
      [[10, 2, -43], [5, 1, 44], 12, 13.5],
      [[27, -2, -35], [14, -1, 42], 10.5, 12.5],
    ]),
    thumb: at(
      pose === 'pitch'
        ? [
            [[-18, -5, 30], [-40, -24, -2], 14, 12],
            [[-40, -24, -2], [-44, -46, -28], 11.2, 9.8],
            [[-44, -46, -28], [-38, -70, -42], 9.8, 8],
          ]
        : [
            [[-18, -6, 30], [-45, -14, 0], 14, 12],
            [[-45, -14, 0], [-60, -22, -29], 11.2, 9.8],
            [[-60, -22, -29], [-65, -30, -54], 9.8, 8],
          ],
    ),
    arm: [
      [[-8, 0, WRIST - 4], [-8, 0, 96], 15, 17],
      [[8, 0, WRIST - 4], [8, 0, 96], 14.5, 17],
      [[-8, 0, 96], [-9, 0, 170], 17, 22],
      [[8, 0, 96], [9, 0, 170], 17, 22],
    ],
  };
}
function field(pose: Pose): (p: P3) => number {
  const { fingers, palm, thumb, arm } = bones(pose);
  return (p) => {
    let d = 1e9;
    for (const b of palm) d = smin(d, cone(p, b), 13);
    for (const b of arm) d = smin(d, cone(p, b), 15);
    let t = 1e9;
    for (const b of thumb) t = smin(t, cone(p, b), 7);
    d = smin(d, t, 15);
    let f = 1e9;
    for (const g of fingers) {
      let e = 1e9;
      for (const b of g) e = smin(e, cone(p, b), 3.5);
      f = smin(f, e, 2.5);
    }
    return smin(d, f, 9);
  };
}
/** 距離の関数の表面を、格子から三角形にする（サーフェスネット） */
function net(f: (p: P3) => number, lo: P3, hi: P3, s: number, out: Solid): void {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / s) + 1),
    [nx, ny, nz] = n,
    v = new Float32Array(nx * ny * nz),
    id = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) v[id(i, j, k)] = f([lo[0] + i * s, lo[1] + j * s, lo[2] + k * s]);
  const pt = new Map<number, { p: P3; n: P3 }>();
  const vert = (i: number, j: number, k: number): { p: P3; n: P3 } => {
    const key = id(i, j, k),
      had = pt.get(key);
    if (had) return had;
    let x = 0,
      y = 0,
      z = 0,
      m = 0;
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2,
        u = e & 1,
        w = (e >> 1) & 1,
        A = ax === 0 ? [0, u, w] : ax === 1 ? [u, 0, w] : [u, w, 0],
        C = A.slice();
      C[ax] = 1;
      const a = v[id(i + A[0], j + A[1], k + A[2])],
        b = v[id(i + C[0], j + C[1], k + C[2])];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      x += A[0] + (C[0] - A[0]) * t;
      y += A[1] + (C[1] - A[1]) * t;
      z += A[2] + (C[2] - A[2]) * t;
      m++;
    }
    const p: P3 = [lo[0] + (i + x / m) * s, lo[1] + (j + y / m) * s, lo[2] + (k + z / m) * s],
      h = 1.2,
      g = [
        f([p[0] + h, p[1], p[2]]) - f([p[0] - h, p[1], p[2]]),
        f([p[0], p[1] + h, p[2]]) - f([p[0], p[1] - h, p[2]]),
        f([p[0], p[1], p[2] + h]) - f([p[0], p[1], p[2] - h]),
      ],
      l = Math.hypot(g[0], g[1], g[2]) || 1,
      r = { p, n: [g[0] / l, g[1] / l, g[2] / l] as P3 };
    pt.set(key, r);
    return r;
  };
  const face = (
    a: { p: P3; n: P3 },
    b: { p: P3; n: P3 },
    c: { p: P3; n: P3 },
    d: { p: P3; n: P3 },
    flip: boolean,
  ): void => {
    const q = flip ? [a, d, c, b] : [a, b, c, d];
    out.tri(q[0].p, q[1].p, q[2].p, q[0].n, q[1].n, q[2].n).tri(q[0].p, q[2].p, q[3].p, q[0].n, q[2].n, q[3].n);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const a = v[id(i, j, k)] < 0;
        if (a !== v[id(i + 1, j, k)] < 0)
          face(vert(i, j - 1, k - 1), vert(i, j, k - 1), vert(i, j, k), vert(i, j - 1, k), !a);
        if (a !== v[id(i, j + 1, k)] < 0)
          face(vert(i - 1, j, k - 1), vert(i - 1, j, k), vert(i, j, k), vert(i, j, k - 1), !a);
        if (a !== v[id(i, j, k + 1)] < 0)
          face(vert(i - 1, j - 1, k), vert(i, j - 1, k), vert(i, j, k), vert(i - 1, j, k), !a);
      }
}
const mirror = (s: Solid): Solid => {
  const o = new Solid();
  for (let i = 0; i < s.d.length; i += 18)
    for (const k of [0, 12, 6]) {
      const j = i + k;
      o.d.push(-s.d[j], s.d[j + 1], s.d[j + 2], -s.d[j + 3], s.d[j + 4], s.d[j + 5]);
    }
  return o;
};
/** 手と手首。left なら左手 */
export function hand(pose: Pose, left = false): Solid {
  const s = new Solid();
  net(field(pose), [-96, -128, -150], [84, 66, 142], 3, s);
  return left ? mirror(s) : s;
}
/** 上着の袖口とシャツの袖 */
export function sleeve(): { coat: Solid; cuff: Solid } {
  const ring = (o: Solid, prof: readonly (readonly [number, number])[], ex: number): void => {
    o.lathe(prof, 40, (u, v, w) => [u * ex, v, w]);
  };
  const coat = new Solid(),
    cuff = new Solid();
  ring(
    coat,
    [
      [112, 30],
      [109, 33],
      [111, 36.5],
      [118, 38],
      [178, 42],
      [400, 54],
    ],
    1.18,
  );
  ring(
    cuff,
    [
      [96, 26],
      [94, 28.5],
      [96, 31],
      [128, 33],
    ],
    1.18,
  );
  return { coat, cuff };
}
