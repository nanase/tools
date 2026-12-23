/** ヘリコプターの場面。前が +x、地面が y = 0、回転の軸が z = 0。機体は浮いている */

import { mulberry32 as rng } from '@lib/num/rng';
import { HELI } from '../motion';
import { dense, FLOATS, type Mat, Mesh, mat, path, TEX, type V2, type V3 } from './mesh';
import { chain, head, skin } from './people';
import { wing } from './plane';
import { poly2, type Sdf, sBox, sCut, sEll, sHull, sU } from './sdf';
import { tree } from './tree';

/** x に沿う胴（断面は [x, 中心の y, 半分の幅, 半分の高さ, 角ばり]、x の大きい順） */
const along = (S: readonly (readonly number[])[]): Sdf => {
  const f = sHull(S);
  return (x, y, z) => f(z, y, x);
};
const DOOR: V2[][] = [
  path(
    [0.62, 2.0],
    [
      [0.6, 2.62],
      [0.62, 2.74, 0.74, 2.74],
      [1.86, 2.71],
      [2.02, 2.7, 2.03, 2.6],
      [2.03, 2.0],
      [2.02, 1.88, 1.9, 1.88],
      [0.74, 1.9],
      [0.62, 1.9, 0.62, 2.0],
    ],
    5,
  ),
  path(
    [-1.0, 2.08],
    [
      [-0.98, 2.58],
      [-0.95, 2.72, -0.8, 2.73],
      [0.24, 2.74],
      [0.36, 2.74, 0.36, 2.62],
      [0.36, 2.0],
      [0.36, 1.9, 0.24, 1.9],
      [-0.82, 1.94],
      [-1.0, 1.96, -1.0, 2.08],
    ],
    5,
  ),
];
const NOSE = path(
  [2.28, 2.0],
  [
    [2.26, 2.68],
    [2.4, 2.78, 2.6, 2.75],
    [3.4, 2.62, 3.9, 2.2, 4.35, 2.0],
    [4.4, 1.6],
    [3.7, 1.52, 3.1, 1.62],
    [2.5, 1.72, 2.28, 1.9],
    [2.28, 2.0],
  ],
  7,
);

export function helicopter(): Mesh {
  const M = new Mesh();
  const white = mat('#e8e6de', 0.18);
  const red = mat('#c0473a', 0.16);
  const navy = mat('#33506f', 0.2);
  const dark = mat('#2b3136', 0.5);
  const steel = mat('#8d969c', 0.35);
  const hull = along([
    [4.26, 1.86, 0.1, 0.08, 2],
    [4.12, 1.87, 0.33, 0.28, 2],
    [3.7, 1.9, 0.57, 0.52, 2.1],
    [2.9, 1.98, 0.76, 0.76, 2.3],
    [1.9, 2.03, 0.83, 0.86, 2.6],
    [0.2, 2.04, 0.84, 0.87, 2.7],
    [-0.9, 2.1, 0.78, 0.8, 2.6],
    [-1.8, 2.32, 0.46, 0.52, 2.3],
    [-2.7, 2.46, 0.27, 0.3, 2.1],
    [-4.6, 2.54, 0.19, 0.2, 2],
    [-7.15, 2.6, 0.12, 0.13, 2],
  ]);
  const cowl = along([
    [2.3, 2.7, 0.3, 0.06, 2.2],
    [1.6, 2.86, 0.38, 0.14, 2.3],
    [0.95, 2.98, 0.46, 0.26, 2.5],
    [-0.6, 2.99, 0.47, 0.28, 2.5],
    [-1.5, 2.9, 0.36, 0.22, 2.4],
    [-2.3, 2.72, 0.16, 0.1, 2.2],
  ]);
  const outer = sU(0.14, hull, cowl);
  const D2 = DOOR.map((d) => poly2(d));
  // 風防の輪郭は、横から見た胴の輪郭より内側に収める
  const nose = dense([...NOSE, NOSE[0]], 0.08)
    .slice(0, -1)
    .map(([x, y]): V2 => {
      for (let i = 0; i < 900 && hull(x, y, 0) > -0.085 - 0.05 * Math.min(1, Math.max(0, x - 2.9)); i++) {
        x += (2.95 - x) * 0.002;
        y += (2.05 - y) * 0.002;
      }
      return [x, y];
    });
  const N2 = poly2(nose);
  const post = (z: number) => 0.03 - Math.abs(z);
  const cab: Sdf = (x, y, z) =>
    Math.max(hull(x, y, z) + 0.055 + 0.09 * Math.min(1, Math.max(0, x - 2.9)), 1.5 - y, -1.2 - x);
  const cutD: Sdf = (x, y, z) => Math.max(Math.min(D2[0](x, y), D2[1](x, y)), 0.45 - Math.abs(z));
  const cutN: Sdf = (x, y, z) => Math.max(N2(x, y), post(z));
  const f = sCut(0, outer, cab, cutD, cutN);
  const sw = (x: number) => (x > 1.6 ? 1.66 - 0.05 * (x - 1.6) : x > -1.2 ? 1.66 : 1.66 + (-1.2 - x) * 0.36);
  const swL = (x: number) => (x < -3.6 ? 2.52 + (x + 3.6) * -0.02 : sw(x));
  M.sdf(f, [-7.2, 1.05, -0.95], [4.4, 3.4, 0.95], 0.035, white, [
    [(p) => Math.min(-0.045 - outer(...p), Math.abs(N2(p[0], p[1])) - 0.08), mat('#6b757c', 0.8)],
    [(p) => Math.min(swL(p[0]) - p[1] + (p[0] < -3.5 ? -0.02 : 0), outer(...p) + 0.045), red],
    [(p) => Math.min(0.035 - Math.abs(p[1] - swL(p[0]) - 0.085), outer(...p) + 0.045), navy],
  ]);
  const side = (x: number, y: number, out = 0): V3 => {
    let z = 1.0;
    for (let i = 0; i < 50; i++) z -= Math.max(-0.03, outer(x, y, z)) * 0.8;
    return [x, y, z + out];
  };
  // 窓のガラスと縁
  const pane: Mat = mat('#4a6b7e', 0.5, 0, TEX.pane);
  const rim = mat('#2a3238', 0.5);
  for (const d of [...DOOR, nose]) {
    const T = new Mesh();
    // 縁から 1 点ずつ中へ寄せた輪を重ねて、面のふくらみに沿わせる
    const cx = d.reduce((a, p) => a + p[0], 0) / d.length;
    const cy = d.reduce((a, p) => a + p[1], 0) / d.length;
    const ring = Array.from({ length: 7 }, (_, i) =>
      [...d, d[0]].map(([x, y]) => side(cx + ((x - cx) * i) / 6, cy + ((y - cy) * i) / 6, -0.015)),
    );
    T.grid(ring, pane);
    for (let i = 0; i < T.count; i++) {
      const o = i * FLOATS;
      const n: V3 = [T.data[o + 3], T.data[o + 4], T.data[o + 5]];
      const s = n[2] < 0 ? -1 : 1;
      M.vert([T.data[o], T.data[o + 1], T.data[o + 2]], [n[0] * s, n[1] * s, n[2] * s], pane);
    }
    M.tube(
      dense([...d, d[0]], 0.05).map(([x, y]) => side(x, y, -0.004)),
      d === nose ? 0.034 : 0.02,
      rim,
      8,
    );
  }
  // 屋根の天窓の筋・扉の合わせ目・取っ手・足掛け
  for (const q of [
    path(
      [2.14, 2.84],
      [
        [2.17, 2.0],
        [2.12, 1.5, 1.9, 1.33],
        [0.6, 1.33],
        [0.5, 1.5],
        [0.49, 2.84],
      ],
      8,
    ),
    path(
      [0.42, 2.84],
      [
        [0.42, 1.5],
        [0.36, 1.35],
        [-0.72, 1.4],
        [-1.0, 1.5, -1.12, 1.9],
        [-1.12, 2.8],
      ],
      8,
    ),
  ])
    M.tube(
      dense(q, 0.05).map(([x, y]) => side(x, y, 0.001)),
      0.008,
      dark,
      5,
    );
  for (const x of [0.66, -0.62]) {
    const p = side(x, 1.74);
    M.box([x, p[1], p[2] + 0.015], [0.2, 0.045, 0.035], steel, 0.012);
  }
  M.tube(
    [
      [1.55, 2.98],
      [-1.7, 2.86],
    ].map(([x, y]) => side(x, y)),
    0.004,
    dark,
    5,
  );
  for (let x = -0.9; x < 0.7; x += 0.13) {
    const p = side(x, 3.02);
    M.box([x, 3.03, p[2]], [0.06, 0.17, 0.02], dark, 0.008);
  }
  // 排気管・灯り・空中線
  M.tube(
    [
      [-1.05, 3.12, 0.22],
      [-1.3, 3.22, 0.3],
      [-1.6, 3.24, 0.36],
    ],
    0.09,
    mat('#5a4a3f', 0.4, 0.6),
    18,
  );
  M.ball([-1.6, 3.24, 0.36], [0.02, 0.075, 0.075], mat('#0b0b0c', 0.9), 14);
  let by = 3.2;
  while (by > 2.4 && outer(-2.2, by, 0) > 0) by -= 0.01;
  M.cyl([-2.2, by - 0.03, 0], [-2.2, by + 0.03, 0], 0.07, dark, 0.06, 14);
  M.ball([-2.2, by + 0.06, 0], [0.07, 0.08, 0.07], mat('#d8291f', 0.1), 14);
  M.tube(
    [
      [1.3, 1.17, 0.1],
      [1.2, 0.98, 0.1],
      [1.0, 0.9, 0.1],
    ],
    0.014,
    dark,
    6,
  );
  // 中の床・座席・計器・人
  M.slab(-1.1, 3.6, 1.42, 1.5, -0.55, 0.55, mat('#3d4246', 0.8));
  const seat = mat('#4a5763', 0.85);
  for (const [x, z] of [
    [1.05, 0.38],
    [1.05, -0.38],
    [-0.6, 0.38],
    [-0.6, -0.38],
  ] as const)
    M.sdf(
      sU(
        0.05,
        sBox([x, 2.05, z], [0.17, 0.85, 0.5], 0.06),
        sBox([x + 0.3, 1.72, z], [0.6, 0.18, 0.5], 0.06),
        sBox([x, 2.53, z], [0.12, 0.2, 0.28], 0.05),
      ),
      [x - 0.2, 1.55, z - 0.33],
      [x + 0.7, 2.72, z + 0.33],
      0.045,
      seat,
    );
  M.slab(2.9, 3.35, 1.5, 2.08, -0.3, 0.3, dark, 0.06);
  const zz = 0.38;
  const suit = mat('#48637f', 0.85);
  skin(
    M,
    sU(
      0.08,
      sEll([1.32, 2.06, zz], [0.15, 0.33, 0.22]),
      chain(
        [
          [1.34, 2.3, zz],
          [1.37, 2.42, zz],
        ],
        [0.08, 0.06],
      ),
      chain(
        [
          [1.36, 2.24, zz + 0.2],
          [1.6, 2.0, zz + 0.24],
          [1.95, 2.04, zz + 0.1],
        ],
        [0.07, 0.055, 0.042],
      ),
      chain(
        [
          [1.35, 1.82, zz + 0.1],
          [1.9, 1.88, zz + 0.12],
          [2.15, 1.55, zz + 0.12],
        ],
        [0.09, 0.07, 0.05],
      ),
    ),
    [
      [1.2, 1.6, zz - 0.2],
      [2.2, 2.3, zz + 0.3],
    ],
    0.14,
    0.03,
    suit,
  );
  M.tube(
    [
      [1.95, 2.04, zz + 0.1],
      [2.05, 1.5, zz],
    ],
    0.018,
    dark,
    8,
  );
  head(M, [1.38, 2.5, zz], [1, 0, 0]);
  skin(M, sEll([1.36, 2.53, zz], [0.135, 0.125, 0.125]), [[1.36, 2.53, zz]], 0.17, 0.02, mat('#eceae2', 0.2), [
    [(p) => p[0] - 1.42 - (p[1] - 2.5) * 0.4, mat('#1b2126', 0.1)],
  ]);
  // 尾翼
  M.prism(
    path(
      [-6.55, 2.68],
      [
        [-6.9, 3.2, -7.3, 3.68],
        [-7.66, 3.7],
        [-7.42, 3.0, -7.3, 2.55],
        [-7.35, 2.2, -7.5, 1.92],
        [-7.18, 1.9],
        [-6.9, 2.2, -6.7, 2.5],
      ],
      6,
    ),
    -0.05,
    0.05,
    navy,
    navy,
    0.03,
  );
  M.prism(
    path(
      [-7.18, 3.52],
      [
        [-7.3, 3.68],
        [-7.66, 3.7],
        [-7.6, 3.5],
      ],
      3,
    ),
    -0.052,
    0.054,
    red,
    red,
    0.02,
  );
  for (const s of [-1, 1])
    M.at({ p: (v) => [-5.4 + (v[2] + 1), 2.56 + v[1], s * v[0]], n: (v) => [v[2], v[1], s * v[0]] }, () =>
      wing(
        M,
        [
          [0.1, 0, -0.95, 0.65, 0.6],
          [1.15, 0, -1.0, 0.52, 0.6],
        ],
        { ...red, rough: 0.5 },
      ),
    );
  M.tube(
    [
      [-7.2, 1.98, 0],
      [-7.5, 1.72, 0],
      [-7.75, 1.7, 0],
    ],
    0.028,
    steel,
    8,
  );
  M.cyl([HELI.tail[0], HELI.tail[1] + 0.06, 0.05], [HELI.tail[0], HELI.tail[1] + 0.06, 0.24], 0.05, steel, 0.05, 14);
  // 回転の軸と操作の棒
  const [mx, my] = HELI.mast;
  M.cyl([mx, 3.1, 0], [mx, my - 0.02, 0], 0.055, steel, 0.055, 18);
  M.lathe(
    [mx, 3.22, 0],
    [0, 1, 0],
    [
      [0, 0.1],
      [0.03, 0.2],
      [0.06, 0.2],
      [0.08, 0.1],
    ],
    dark,
    26,
  );
  for (let k = 0; k < 4; k++) {
    const a = 0.5 + (k * Math.PI) / 2;
    M.cyl(
      [mx + 0.18 * Math.cos(a), 3.27, 0.18 * Math.sin(a)],
      [mx + 0.15 * Math.cos(a), my - 0.03, 0.15 * Math.sin(a)],
      0.018,
      steel,
      0.018,
      8,
    );
  }
  // そりと支柱
  const sk = mat('#5b646b', 0.35);
  const y0 = 0.72;
  for (const s of [-1, 1]) {
    M.tube(
      [
        [-1.75, y0 + 0.02, s * 1.02],
        [-1.6, y0, s * 1.02],
        [2.1, y0, s * 1.02],
        [2.45, y0 + 0.05, s * 1.02],
        [2.7, y0 + 0.22, s * 1.02],
        [2.78, y0 + 0.36, s * 1.02],
      ],
      0.05,
      sk,
      14,
    );
    for (const x of [-0.75, 1.35])
      M.tube(
        [
          [x, 1.24, s * 0.3],
          [x, 1.16, s * 0.66],
          [x, y0 + 0.2, s * 0.96],
          [x, y0 + 0.02, s * 1.02],
        ],
        0.042,
        sk,
        12,
      );
    M.slab(0.4, 1.0, y0 + 0.32, y0 + 0.36, s * 0.93 - 0.08, s * 0.93 + 0.08, sk, 0.012);
  }
  for (const x of [0.45, 0.95]) M.cyl([x, y0 + 0.33, 0.93], [x + 0.05, y0, 1.02], 0.018, sk, 0.018, 8);
  return M;
}
/** 発着場 */
export function pad(): Mesh {
  const M = new Mesh();
  const R = rng(61);
  const [cx] = HELI.mast;
  const grass = mat('#66854f');
  const con = mat('#7e868b', 0.85);
  const paint = mat('#eceae0', 0.7);
  M.slab(-260, 260, -0.4, -0.05, -320, 12, grass);
  const N = 72;
  const disc = (r0: number, r1: number, y: number, m: Mat) =>
    M.lathe(
      [cx, y, 0],
      [0, 1, 0],
      [
        [0, r0],
        [0, r1],
      ],
      m,
      N,
      true,
    );
  M.lathe(
    [cx, -0.2, 0],
    [0, 1, 0],
    [
      [0, 4.6],
      [0.2, 4.55],
      [0.2, 0],
    ],
    con,
    N,
    true,
  );
  disc(3.75, 3.98, 0.004, paint);
  for (const x of [-1.05, 1.05]) M.slab(cx + x - 0.26, cx + x + 0.26, 0, 0.004, -1.75, 1.75, paint);
  M.slab(cx - 0.8, cx + 0.8, 0, 0.004, -0.27, 0.27, paint);
  // 縁の灯り
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * 2 * Math.PI + 0.1;
    const p: V3 = [cx + 4.85 * Math.cos(a), -0.05, 4.85 * Math.sin(a)];
    M.cyl(p, [p[0], 0.06, p[2]], 0.09, mat('#4b5055', 0.6), 0.07, 12);
    M.ball([p[0], 0.09, p[2]], [0.065, 0.07, 0.065], mat('#e8c23a', 0.15), 12);
  }
  // 誘導路と、停めた消火器の台・柵・木
  M.slab(-30, 30, -0.1, 0.002, -10.5, -7.6, con);
  for (let x = -30; x < 30; x += 1.6) M.slab(x, x + 0.9, 0, 0.006, -9.1, -8.98, mat('#d9b13c'));
  for (let x = -14; x < 16; x += 1.5) M.slab(x - 0.04, x + 0.04, -0.05, 1.0, -12.04, -11.96, mat('#c9ccc8'));
  for (const y of [0.45, 0.9]) M.slab(-16, 18, y, y + 0.06, -12.03, -11.97, mat('#c9ccc8'));
  for (const [x, z, s] of [
    [-8.5, -13.5, 2.3],
    [-3.4, -14, 2.8],
    [2.2, -13.6, 2.2],
    [6, -14.2, 2.7],
    [-5.8, -5.6, 1.3],
    [7.6, -5.4, 1.2],
  ])
    tree(M, R, x, -0.05, z, s, '#557c4a', 0);
  return M;
}
