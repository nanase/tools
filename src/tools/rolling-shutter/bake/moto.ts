/** モトクロスの場面。車体は両輪の中心の中点が原点で、前が +x。コースの地面が y = 0 */

import { mulberry32 as rng } from '@lib/num/rng';
import { MOTO } from '../motion';
import { type Mat, Mesh, mat, mix3, path, TEX, type V2, type V3 } from './mesh';
import { chain, skin } from './people';
import { type Sdf, sBox, sCap, sEll, sU } from './sdf';
import { tree } from './tree';

/** 車体と乗る人（車輪の回る部分を除く） */
export function motorcycle(num: readonly number[]): Mesh {
  const M = new Mesh();
  const orange = mat('#e4560f', 0.25);
  const white = mat('#efeee8', 0.3);
  const black = mat('#17191b', 0.55);
  const alu = mat('#b5babe', 0.32, 0.85);
  const gold = mat('#c8922a', 0.25, 0.8);
  const eng = mat('#6d7175', 0.45, 0.6);
  const T = TEX.cloth;
  const RH: V3 = [MOTO.hubs[0], 0, 0];
  const FH: V3 = [MOTO.hubs[1], 0, 0];
  const cyl = (a: V3, b: V3, r: number, m: Mat, r1 = r) => M.cyl(a, b, r, m, r1, 14);
  // タイヤの丸い胴（ブロックは回る絵のほうに付ける）
  for (const h of [RH, FH])
    M.lathe(
      h,
      [0, 0, 1],
      Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12) * 2 * Math.PI;
        return [0.05 * Math.sin(a), 0.262 + 0.045 * Math.cos(a)] as const;
      }),
      mat('#1d1d1e', 0.85),
      56,
    );
  // スイングアームとばね
  const piv: V3 = [-0.1, 0.24, 0];
  for (const s of [-1, 1]) {
    M.sdf(
      sCap([RH[0], 0, s * 0.105], [piv[0], piv[1], s * 0.09], 0.032, 0.045),
      [-0.85, -0.08, s * 0.1 - 0.08],
      [0, 0.32, s * 0.1 + 0.08],
      0.018,
      alu,
    );
    cyl([RH[0], 0, s * 0.03], [RH[0], 0, s * 0.15], 0.03, alu);
    // 前のフォーク
    cyl([FH[0], 0, s * 0.1], [0.6, 0.45, s * 0.1], 0.034, black, 0.036);
    cyl([0.6, 0.45, s * 0.1], [0.42, 1.0, s * 0.1], 0.033, gold);
    cyl([FH[0], 0, s * 0.02], [FH[0], 0, s * 0.13], 0.026, alu);
  }
  for (const [x, y] of [
    [0.535, 0.65],
    [0.44, 0.94],
  ])
    M.box([x, y, 0], [0.09, 0.05, 0.27], black, 0.015);
  cyl([-0.36, 0.2, 0], [-0.24, 0.62, 0], 0.026, black);
  M.tube(
    Array.from({ length: 60 }, (_, i) => {
      const a = i * 0.72;
      const u = i / 59;
      return [-0.35 + 0.1 * u + 0.05 * Math.cos(a), 0.24 + 0.32 * u, 0.05 * Math.sin(a)] as V3;
    }),
    0.009,
    mat('#e6b422', 0.3),
    6,
  );
  // フレーム・エンジン
  for (const s of [-1, 1]) {
    M.tube(
      [
        [0.43, 0.84, s * 0.05],
        [0.24, 0.62, s * 0.12],
        [-0.06, 0.54, s * 0.13],
        [-0.12, 0.24, s * 0.12],
        [0.02, 0.06, s * 0.1],
      ],
      0.024,
      black,
      10,
    );
    M.tube(
      [
        [0.43, 0.8, s * 0.03],
        [0.3, 0.4, s * 0.08],
        [0.2, 0.08, s * 0.1],
        [0.02, 0.06, s * 0.1],
      ],
      0.019,
      black,
      10,
    );
    M.tube(
      [
        [-0.06, 0.56, s * 0.12],
        [-0.4, 0.72, s * 0.1],
        [-0.72, 0.78, s * 0.07],
      ],
      0.015,
      black,
      8,
    );
  }
  M.sdf(
    sU(
      0.03,
      sBox([0.03, 0.22, 0], [0.34, 0.25, 0.23], 0.05),
      sCap([-0.04, 0.2, -0.13], [-0.04, 0.2, 0.14], 0.1),
      sCap([0.12, 0.17, -0.12], [0.12, 0.17, 0.135], 0.075),
    ),
    [-0.2, 0.03, -0.2],
    [0.26, 0.4, 0.2],
    0.016,
    eng,
  );
  for (let i = 0; i < 6; i++) M.box([0.12 + i * 0.006, 0.36 + i * 0.03, 0], [0.19, 0.016, 0.2], eng, 0.005);
  M.box([0.155, 0.56, 0], [0.2, 0.09, 0.19], eng, 0.02);
  for (let k = 0; k < 6; k++)
    M.cyl(
      [-0.04 + 0.075 * Math.cos(k), 0.2 + 0.075 * Math.sin(k), 0.14],
      [-0.04 + 0.075 * Math.cos(k), 0.2 + 0.075 * Math.sin(k), 0.15],
      0.009,
      alu,
      0.009,
      8,
    );
  // 排気管
  M.tube(
    [
      [0.25, 0.5, 0.05],
      [0.36, 0.4, 0.08],
      [0.33, 0.24, 0.12],
      [0.16, 0.24, 0.17],
      [-0.1, 0.4, 0.17],
      [-0.36, 0.55, 0.16],
      [-0.5, 0.62, 0.155],
    ],
    0.024,
    mat('#8a6a52', 0.35, 0.7),
    12,
  );
  M.sdf(
    sCap([-0.52, 0.64, 0.155], [-0.88, 0.75, 0.15], 0.058, 0.062),
    [-1.0, 0.54, 0.06],
    [-0.42, 0.85, 0.24],
    0.018,
    alu,
  );
  M.cyl([-0.93, 0.765, 0.15], [-0.965, 0.775, 0.15], 0.035, black, 0.03, 14);
  // 樹脂の外装: 後ろのフェンダー・側面のゼッケン・シート・タンク・前の泥よけ
  const slabPoly = (P: V2[], w: number, m: Mat, z0 = 0) => {
    M.prism(P, z0 - w, z0 + w, m, m, 0.012);
  };
  slabPoly(
    path(
      [-0.5, 0.82],
      [
        [-0.9, 0.9, -1.2, 1.02],
        [-1.21, 0.98],
        [-0.95, 0.84, -0.56, 0.7],
      ],
      6,
    ),
    0.085,
    orange,
  );
  for (const s of [-1, 1]) {
    const P = path(
      [-0.64, 0.58],
      [
        [-0.3, 0.52],
        [-0.18, 0.62, -0.18, 0.8],
        [-0.62, 0.82],
        [-0.7, 0.7, -0.64, 0.58],
      ],
      5,
    );
    M.prism(P, s > 0 ? 0.12 : -0.14, s > 0 ? 0.14 : -0.12, white, white, 0.008);
  }
  M.decal([-0.6, 0.6, 0.1415], [-0.24, 0.6, 0.1415], [-0.24, 0.79, 0.1415], [-0.6, 0.79, 0.1415], num);
  M.sdf(
    sU(
      0.05,
      sCap([-0.72, 0.85, 0], [-0.2, 0.84, 0], 0.045, 0.06),
      sCap([-0.2, 0.84, 0], [0.14, 0.9, 0], 0.06, 0.05),
      sCap([-0.6, 0.84, -0.05], [-0.1, 0.83, -0.06], 0.045),
      sCap([-0.6, 0.84, 0.05], [-0.1, 0.83, 0.06], 0.045),
    ),
    [-0.85, 0.7, -0.16],
    [0.24, 1.0, 0.16],
    0.018,
    black,
  );
  const shroud: Sdf = (x, y, z) =>
    sU(
      0.05,
      sEll([0.18, 0.76, 0], [0.22, 0.16, 0.14]),
      sEll([0.3, 0.74, 0.12], [0.17, 0.2, 0.05]),
      sEll([0.3, 0.74, -0.12], [0.17, 0.2, 0.05]),
      sEll([0.2, 0.6, 0.135], [0.13, 0.09, 0.035]),
      sEll([0.2, 0.6, -0.135], [0.13, 0.09, 0.035]),
    )(x, y, z);
  M.sdf(shroud, [-0.1, 0.45, -0.22], [0.52, 1.0, 0.22], 0.016, orange, [
    [(p) => Math.min(0.045 - Math.abs(p[1] - 0.66 - (p[0] - 0.2) * 0.75), Math.abs(p[2]) - 0.1), white],
    [(p) => Math.min(0.01 - Math.abs(p[1] - 0.66 - (p[0] - 0.2) * 0.75), Math.abs(p[2]) - 0.1), black],
  ]);
  M.sdf(
    (x, y, z) => Math.max(sEll([0.78, 0.44, 0], [0.4, 0.09, 0.085])(x, y, z), 0.455 - 0.06 * (x - 0.7) ** 2 * 6 - y),
    [0.3, 0.36, -0.12],
    [1.2, 0.56, 0.12],
    0.014,
    orange,
  );
  M.prism(
    path(
      [0.5, 0.78],
      [
        [0.62, 0.84],
        [0.56, 1.1],
        [0.45, 1.06],
        [0.5, 0.78],
      ],
      3,
    ),
    -0.1,
    0.1,
    white,
    white,
    0.02,
  );
  // ハンドル
  cyl([0.42, 1.0, 0], [0.38, 1.07, 0], 0.018, alu);
  M.tube(
    [
      [0.31, 1.08, -0.4],
      [0.34, 1.09, -0.2],
      [0.4, 1.06, -0.05],
      [0.4, 1.06, 0.05],
      [0.34, 1.09, 0.2],
      [0.31, 1.08, 0.4],
    ],
    0.014,
    alu,
    8,
  );
  for (const s of [-1, 1]) {
    cyl([0.32, 1.085, s * 0.27], [0.31, 1.08, s * 0.41], 0.02, black);
    M.sdf(
      sEll([0.4, 1.07, s * 0.34], [0.025, 0.06, 0.09]),
      [0.34, 0.98, s * 0.34 - 0.12],
      [0.46, 1.16, s * 0.34 + 0.12],
      0.014,
      orange,
    );
    M.slab(-0.09, 0.03, 0.285, 0.31, s > 0 ? 0.13 : -0.22, s > 0 ? 0.22 : -0.13, alu, 0.006);
  }
  // 乗る人: 立ち気味で前かがみ
  const suit = mat('#e6e4dc', 0.75, 0, T);
  const jersey = mat('#d14c0e', 0.75, 0, T);
  const boot = mat('#ebeae4', 0.4);
  const hipC: V3 = [-0.24, 1.0, 0];
  for (const s of [-1, 1]) {
    const L: V3[] = [
      [-0.23, 0.98, s * 0.09],
      [0.16, 0.76, s * 0.19],
      [-0.03, 0.42, s * 0.175],
    ];
    skin(M, chain(L, [0.098, 0.074, 0.058]), L, 0.13, 0.017, suit, [
      [(p) => Math.min(0.075 - Math.hypot(p[0] - 0.19, p[1] - 0.75), 1), black],
      [(p) => 0.014 - Math.abs((p[0] + 0.05) * 0.5 + (p[1] - 0.88) * 0.87 - 0.0) + (p[0] > 0.08 ? -1 : 0), jersey],
    ]);
    const an: V3 = [-0.04, 0.4, s * 0.175];
    skin(
      M,
      sU(
        0.035,
        sCap([-0.02, 0.5, an[2]], an, 0.066, 0.056),
        sEll([0.03, 0.335, an[2]], [0.13, 0.036, 0.05]),
        sEll([-0.05, 0.35, an[2]], [0.06, 0.05, 0.052]),
      ),
      [an, [0.05, 0.34, an[2]]],
      0.17,
      0.014,
      boot,
      [
        [(p) => 0.312 - p[1], black],
        [
          (p) =>
            Math.min(0.009 - Math.abs(((((p[1] + 0.0) % 0.055) + 0.055) % 0.055) - 0.027), p[1] - 0.38, p[0] + 0.02),
          black,
        ],
      ],
    );
  }
  skin(
    M,
    sU(
      0.09,
      sEll(hipC, [0.13, 0.12, 0.15]),
      sEll([-0.12, 1.12, 0], [0.13, 0.15, 0.155]),
      sEll([0.02, 1.27, 0], [0.14, 0.13, 0.19]),
    ),
    [hipC, [0.05, 1.32, 0]],
    0.2,
    0.018,
    jersey,
    [
      [(p) => 0.98 + (p[0] + 0.24) * 0.6 - p[1], suit],
      [(p) => 0.035 - Math.abs((p[0] + 0.05) * 0.75 + (p[1] - 1.2) * 0.66), white],
      [(p) => 0.012 - Math.abs((p[0] + 0.05) * 0.75 + (p[1] - 1.2) * 0.66 - 0.05), black],
    ],
  );
  for (const s of [-1, 1]) {
    const A: V3[] = [
      [0.06, 1.31, s * 0.17],
      [0.2, 1.14, s * 0.33],
      [0.3, 1.1, s * 0.33],
    ];
    skin(M, chain(A, [0.072, 0.056, 0.042]), A, 0.1, 0.015, jersey);
    M.ball([0.32, 1.09, s * 0.335], [0.052, 0.045, 0.055], black, 16);
  }
  // ヘルメットとゴーグル
  const hc: V3 = [0.19, 1.51, 0];
  const helm = sU(0.03, sEll(hc, [0.155, 0.145, 0.125]), sEll([0.31, 1.435, 0], [0.09, 0.05, 0.075]));
  skin(M, helm, [hc, [0.36, 1.43, 0]], 0.2, 0.013, white, [
    [(p) => Math.min(0.02 - Math.abs(p[1] - 1.5 - (p[0] - 0.1) * 0.35), 0.2 - p[0]), orange],
    [(p) => Math.min(0.045 - Math.abs(p[1] - 1.515), p[0] - 0.235), mat('#0c3a52', 0.05)],
    [(p) => Math.min(0.02 - Math.abs(p[1] - 1.515), 0.235 - p[0], p[0] - 0.04), black],
    [(p) => Math.min(0.012 - Math.abs(p[1] - 1.44), p[0] - 0.32), black],
  ]);
  M.sdf(
    (x, y, z) => Math.max(sEll([0.32, 1.6, 0], [0.16, 0.05, 0.1])(x, y, z), 1.595 - (x - 0.3) * 0.05 - y),
    [0.1, 1.56, -0.13],
    [0.52, 1.67, 0.13],
    0.011,
    orange,
  );
  return M;
}
export function motoWheel(): Mesh {
  const M = new Mesh();
  const rub = mat('#242425', 0.8);
  const rim = mat('#1d4f94', 0.25, 0.5);
  const st = mat('#c9ced1', 0.25, 0.8);
  const N = 30;
  for (let k = 0; k < N; k++) {
    const a = (k * 2 * Math.PI) / N;
    M.at(
      {
        p: (v) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]],
        n: (v) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]],
      },
      () => {
        M.box([0.312, 0, 0.022], [0.034, 0.034, 0.03], rub, 0.004);
        M.box([0.298, 0.033, 0.036], [0.028, 0.026, 0.022], rub, 0.004);
      },
    );
  }
  M.lathe(
    [0, 0, 0],
    [0, 0, 1],
    [
      [0.02, 0.222],
      [0.035, 0.226],
      [0.035, 0.238],
      [0.0, 0.242],
    ],
    rim,
    64,
  );
  for (let k = 0; k < 32; k++) {
    const a = (k * Math.PI) / 16;
    const h = a + (k % 4 < 2 ? 0.8 : -0.8);
    M.cyl(
      [0.045 * Math.cos(h), 0.045 * Math.sin(h), 0.03],
      [0.226 * Math.cos(a), 0.226 * Math.sin(a), 0.01],
      0.0028,
      st,
      0.0028,
      5,
    );
  }
  M.lathe(
    [0, 0, 0.032],
    [0, 0, 1],
    [
      [0, 0.118],
      [0.004, 0.118],
      [0.004, 0.072],
      [0, 0.072],
    ],
    st,
    48,
    true,
  );
  for (let k = 0; k < 14; k++) {
    const a = (k * Math.PI) / 7;
    M.cyl(
      [0.095 * Math.cos(a), 0.095 * Math.sin(a), 0.03],
      [0.095 * Math.cos(a), 0.095 * Math.sin(a), 0.038],
      0.0085,
      mat('#1b1c1e', 0.8),
      0.0085,
      8,
    );
  }
  for (let k = 0; k < 5; k++) {
    const a = (k * 2 * Math.PI) / 5;
    M.cyl(
      [0.02 * Math.cos(a), 0.02 * Math.sin(a), 0.034],
      [0.08 * Math.cos(a), 0.08 * Math.sin(a), 0.034],
      0.009,
      st,
      0.008,
      6,
    );
  }
  M.cyl([0, 0, 0], [0, 0, 0.05], 0.04, mat('#c8922a', 0.3, 0.8), 0.034, 20);
  return M;
}
/** コース・観客席・木立 */
export function track(ad: readonly number[]): Mesh {
  const M = new Mesh();
  const R = rng(51);
  const dirt = mat('#75522f', 0.95, 0, TEX.dirt);
  const d2 = mat('#654526', 0.95, 0, TEX.dirt);
  const X = 16;
  const zb = -6.2;
  // でこぼこの地面（わだち・右の着地の斜面・左の踏み切りの台）
  const hgt = (x: number, z: number) => {
    const rut =
      0.035 * Math.sin(z * 7 + Math.sin(x * 0.7) * 1.2) + 0.03 * Math.sin(x * 2.3 + z * 1.7) * Math.sin(z * 3.1);
    const land = 1.25 / (1 + Math.exp(-(x - 5.6) * 1.7));
    const roll = 0.32 * Math.exp(-(((x + 4.6) / 1.1) ** 2)) + 0.26 * Math.exp(-(((x - 1.4) / 0.9) ** 2));
    const e = Math.min(1, Math.max(0, (z - zb - 0.3) / 1.2)) * Math.min(1, Math.max(0, (6 - z) / 1.5));
    return (land + roll) * e + rut - 0.02;
  };
  const nx = 240;
  const nz = 70;
  const G = Array.from({ length: nx + 1 }, (_, i) =>
    Array.from({ length: nz + 1 }, (_, j) => {
      const x = -X + (2 * X * i) / nx;
      const z = zb + ((6 - zb) * j) / nz;
      return [x, hgt(x, z), z] as V3;
    }),
  );
  M.grid(G, (_, j) => (j % 9 < 2 ? d2 : dirt), false, true);
  for (let i = 0; i < 1100; i++) {
    const x = -X + 2 * X * R();
    const z = zb + 0.5 + R() * (5 - zb);
    const s = 0.02 + 0.05 * R() * R();
    M.ball([x, hgt(x, z) + s * 0.3, z], [s, s * 0.7, s], d2, 6);
  }
  M.slab(-60, 60, -0.4, -0.03, -120, zb + 0.1, mat('#4a6129', 0.95, 0, TEX.grass));
  // 看板と、俵のクッション
  const zs = zb - 0.25;
  const cols = ['#c8421f', '#e8e4d8', '#1d4a8c', '#e0a51c'];
  let k = 0;
  for (let x = -X; x < X; x += 2.4, k++) {
    M.slab(x + 0.03, x + 2.37, 0.03, 0.92, zs - 0.06, zs, mat(cols[k % 4], 0.45), 0.012);

    const dark = k % 2 === 1;
    if (!dark)
      M.decal(
        [x + 0.35, 0.27, zs + 0.004],
        [x + 2.05, 0.27, zs + 0.004],
        [x + 2.05, 0.74, zs + 0.004],
        [x + 0.35, 0.74, zs + 0.004],
        ad,
      );
    else M.slab(x + 0.03, x + 2.37, 0.4, 0.58, zs, zs + 0.006, mat('#c8421f', 0.45));
    M.slab(x - 0.03, x + 0.03, -0.1, 1.0, zs - 0.12, zs + 0.03, mat('#565c61', 0.5));
  }
  for (let x = -X; x < X; x += 1.02)
    if (R() < 0.62)
      M.box([x, 0.2, zs + 0.45 + R() * 0.08], [0.95, 0.42, 0.45], mat('#b9903f', 0.95, 0, TEX.wood), 0.05);
  // 観客席: 段に座る人
  const z0 = zs - 1.6;
  const rows = 5;
  const base = 1.0;
  const con = mat('#8d8f8e', 0.85, 0, TEX.concrete);
  const sx = X * 1.35;
  M.slab(-sx, sx, 0, base + 0.15, z0 - 0.1, z0, con);
  const cl = ['#c23b2c', '#ebe8de', '#2a5599', '#dca026', '#2f3237', '#3a7d49', '#d65a26', '#7a93a8'];
  const hair = ['#2a201a', '#4a3426', '#1b1b1d', '#d9d4c6', '#b03a2a', '#2c4d85'];
  // 手前の車体より目立たないように、服と髪の色を椅子の色へ寄せる
  const calm = (m: Mat): Mat => ({
    ...m,
    c: mix3(m.c, [0.12, 0.17, 0.24], 0.25),
  });
  for (let r = 0; r < rows; r++) {
    const y = base + r * 0.42;
    const z = z0 - r * 0.78;
    M.slab(-sx, sx, y - 0.6, y, z - 0.9, z, con);
    M.slab(-sx, sx, y, y + 0.32, z - 0.72, z - 0.45, mat('#30557f', 0.6), 0.02);
    for (let x = -sx + R() * 0.3; x < sx; x += 0.52 + R() * 0.14) {
      if (Math.abs(((((x + 0.75 + 2.7) % 5.4) + 5.4) % 5.4) - 2.7) < 0.95 || R() < 0.1) continue;
      const c = calm(mat(cl[(R() * cl.length) | 0], 0.85));
      const b = y + 0.32;
      const zz = z - 0.55 + R() * 0.06;
      const up = R() < 0.12;
      M.ball([x, b + 0.24, zz], [0.19, 0.29, 0.13], c, 9);
      M.ball(
        [x, b + 0.62, zz + 0.02],
        [0.092, 0.115, 0.1],
        calm(mat(['#d9a27c', '#a8744f', '#e8bf9c'][(R() * 3) | 0], 0.7)),
        9,
      );
      M.ball([x, b + 0.665, zz - 0.012], [0.102, 0.095, 0.106], calm(mat(hair[(R() * hair.length) | 0], 0.8)), 9);
      for (const s of [-1, 1])
        M.cyl(
          [x + s * 0.17, b + 0.4, zz],
          up ? [x + s * 0.25, b + 0.86, zz + 0.05] : [x + s * 0.13, b + 0.1, zz + 0.24],
          0.05,
          c,
          0.04,
          6,
        );
      M.box(
        [x, b + 0.03, zz + 0.2],
        [0.32, 0.13, 0.36],
        mat(['#2b3546', '#5a5348', '#1f2226', '#7d7a70'][(R() * 4) | 0], 0.85),
        0.04,
      );
    }
  }

  // 席の後ろの手すりと旗
  const zt = z0 - rows * 0.78 - 0.2;
  const ty = 1.0 + rows * 0.42 - 0.42;
  const pole = mat('#c9ccca', 0.5);
  for (const y of [0.5, 1.0]) M.slab(-sx, sx, ty + y, ty + y + 0.05, zt - 0.05, zt, pole);
  for (let x = -sx; x <= sx; x += 1.35) M.slab(x - 0.03, x + 0.03, ty - 0.4, ty + 1.05, zt - 0.06, zt, pole);
  for (let x = -sx + 1.8, i = 0; x <= sx; x += 5.4, i++) {
    M.cyl([x, ty, zt], [x, ty + 2.9, zt], 0.04, pole, 0.03, 8);
    const g = Array.from({ length: 9 }, (_, a) =>
      [0, 1].map((b): V3 => [x + a * 0.16, ty + 2.8 - 0.75 * b - 0.02 * a, zt + 0.09 * Math.sin(a * 0.9 + i)]),
    );
    M.grid(g, mat(cols[(i * 2) % 4], 0.8));
  }
  for (let i = 0; i < 56; i++)
    tree(M, R, -90 + R() * 180, 0, -52 - R() * 26, 7 + R() * 5, R() < 0.5 ? '#3c5a2c' : '#486a33', 420);
  return M;
}
