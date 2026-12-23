/** 自動車の場面。車の手前の側面が z = 0、路面が y = 0。自転車は自分の座標で、路面が y = −0.35 */

import { mulberry32 as rng } from '@lib/num/rng';
import { BIKE, CAR } from '../motion';
import { add, dense, FLOATS, type Mat, Mesh, mat, path, TEX, type V2, type V3 } from './mesh';
import { chain, head, SKIN_TONE, skin } from './people';
import { poly2, type Sdf, sAnd, sBox, sCut, sEll, sU, xy } from './sdf';
import { tree } from './tree';

const HW = 0.88;
/** 横から見た車体の輪郭 */
const BODY = path(
  [-2.2, 0.24],
  [
    [-2.28, 0.4, -2.27, 0.66],
    [-2.25, 0.9, -2.17, 1.0],
    [-2.05, 1.22, -1.9, 1.38, -1.62, 1.43],
    [-0.9, 1.5, -0.25, 1.51, 0.14, 1.45],
    [0.5, 1.36, 0.78, 1.14, 1.06, 0.99],
    [1.5, 0.94, 1.95, 0.88, 2.13, 0.76],
    [2.27, 0.66, 2.29, 0.45, 2.22, 0.28],
    [2.1, 0.2],
    [-2.1, 0.2],
  ],
  7,
);
/** 側面の窓（前後 2 枚と後ろの小窓） */
const WIN: V2[][] = [
  path(
    [-0.5, 1.0],
    [
      [-0.5, 1.4],
      [-0.1, 1.42, 0.08, 1.38],
      [0.4, 1.29, 0.7, 1.06],
      [0.72, 1.0],
    ],
    6,
  ),
  path(
    [-1.42, 1.0],
    [
      [-1.46, 1.37],
      [-1.0, 1.41, -0.6, 1.405],
      [-0.6, 1.0],
    ],
    5,
  ),
  path(
    [-1.95, 1.04],
    [
      [-1.82, 1.25, -1.7, 1.32],
      [-1.56, 1.36],
      [-1.52, 1.0],
    ],
    5,
  ),
];
const hw = (x: number, y: number): number =>
  HW - 0.34 * Math.max(0, y - 0.93) - 0.17 * (Math.abs(x) / 2.27) ** 4 - 0.05 * Math.max(0, 0.5 - y);

const PAINT = {
  body: mat('#3f6fa8', 0.6),
  trim: mat('#2a2f34', 0.5),
  lamp: mat('#e6ebe6', 0.06),
  tail: mat('#a81a1c', 0.12),
  chrome: mat('#cdd1d4', 0.15),
};

/** 車体と、中の座席・運転する人。車輪は別 */
export function car(): Mesh {
  const M = new Mesh();
  const c = PAINT;
  const P = poly2(BODY.slice().reverse());
  const crease = (y: number) =>
    0.012 * Math.exp(-(((y - 0.8) / 0.05) ** 2)) - 0.014 * Math.exp(-(((y - 0.5) / 0.1) ** 2));
  const half = xy((x, y) => hw(x, y) + crease(y));
  const side: Sdf = (x, y, z) => (Math.abs(z + HW) - half(x, y)) * 0.93;
  const outer = sAnd(0.13, P, side);
  const arch = xy((x, y) => Math.min(...CAR.wheels.map((w) => Math.hypot(x - w, y - CAR.wy))) - 0.355);
  const W2 = WIN.map((w) => poly2(w));
  const win = xy((x, y) => Math.min(W2[0](x, y), W2[1](x, y), W2[2](x, y)));
  const front = (p: V3) =>
    Math.min(
      p[0] - (0.27 + 0.03 * Math.abs(p[2] + HW)),
      1.02 - 0.06 * (p[2] + HW) ** 2 - p[0],
      0.62 - (p[1] - 1) * 0.3 - Math.abs(p[2] + HW),
      p[1] - 0.98,
    );
  const rear = (p: V3) => Math.min(-1.7 - p[0], p[1] - 1.05, 0.6 - Math.abs(p[2] + HW));
  // 中をくり抜き、窓を開ける
  const cab: Sdf = (x, y, z) => Math.max(outer(x, y, z) + 0.05, 0.62 - y, x - 1.0);
  const cut: Sdf = (x, y, z) => Math.max(win(x, y), Math.abs(z + HW) - 1);
  const wind: Sdf = (x, y, z) => -front([x, y, z]);
  const f = sCut(0, sCut(0.012, outer, arch), cab, cut, wind);
  const lampF = poly2(
    path(
      [1.72, 0.79],
      [
        [1.95, 0.8, 2.12, 0.72],
        [2.3, 0.62],
        [2.3, 0.56],
        [2.0, 0.6, 1.72, 0.74],
        [1.72, 0.79],
      ],
      4,
    ).reverse(),
  );
  const lampR = poly2([
    [-2.4, 0.78],
    [-1.96, 0.8],
    [-2.02, 0.98],
    [-2.4, 1.02],
  ]);
  const paint: (readonly [(p: V3) => number, Mat])[] = [
    [(p) => 0.29 - p[1], c.trim],
    [(p) => -lampF(p[0], p[1]), c.lamp],
    [(p) => -lampR(p[0], p[1]), c.tail],
    [(p) => Math.min(p[0] - 2.05, 0.46 - p[1], p[1] - 0.3, 0.6 - Math.abs(p[2] + HW)), c.trim],
    [(p) => Math.min(p[0] - 2.05, 0.68 - p[1], p[1] - 0.57, 0.5 - Math.abs(p[2] + HW)), c.trim],
    [(p) => (Math.abs(p[2] + HW) > 0.45 && p[1] > 0.965 ? 0.03 - win(p[0], p[1]) : -1), c.trim],
    [rear, mat('#263642', 0.05)],
  ];
  M.sdf(f, [-2.35, 0.12, -1.82], [2.35, 1.58, 0.06], 0.024, c.body, paint);
  // 面に沿う線（ドアの合わせ目）と、取っ手・ミラー
  const onSide = (x: number, y: number, out = 0.001): V3 => {
    let z = 0.05;
    for (let i = 0; i < 40; i++) z -= Math.max(-0.02, outer(x, y, z)) * 0.8;
    return [x, y, z + out];
  };
  const dark = mat('#23292e', 0.6);
  const seam = (pts: readonly V2[]) =>
    M.tube(
      dense(pts, 0.03).map(([x, y]) => onSide(x, y, 0.001)),
      0.0055,
      dark,
      5,
    );
  seam(
    path(
      [0.8, 0.99],
      [
        [0.86, 0.75, 0.8, 0.5],
        [0.72, 0.33],
      ],
      8,
    ),
  );
  seam(
    path(
      [-0.55, 1.0],
      [
        [-0.54, 0.6],
        [-0.56, 0.33],
      ],
      8,
    ),
  );
  seam(
    path(
      [-1.47, 1.0],
      [
        [-1.5, 0.85, -1.3, 0.76],
        [-1.05, 0.7, -0.93, 0.5],
        [-0.9, 0.34],
      ],
      8,
    ),
  );
  seam([
    [0.72, 0.33],
    [-0.1, 0.32],
    [-0.9, 0.34],
  ]);
  for (const x of [-0.4, -1.32]) {
    const p = onSide(x + 0.08, 0.87);
    M.box([p[0], p[1], p[2] + 0.012], [0.17, 0.032, 0.03], c.chrome, 0.012);
  }
  const mir = onSide(0.66, 1.0);
  M.sdf(
    sU(
      0.03,
      sEll([mir[0] - 0.02, 1.05, mir[2] + 0.1], [0.07, 0.062, 0.095]),
      sBox([mir[0], 1.0, mir[2] + 0.02], [0.05, 0.03, 0.1], 0.012),
    ),
    [mir[0] - 0.15, 0.93, mir[2] - 0.05],
    [mir[0] + 0.12, 1.15, mir[2] + 0.24],
    0.014,
    c.body,
  );
  // 窓の下のモール
  M.tube(
    [
      [-1.93, 1.0],
      [-1.0, 0.99],
      [0, 0.985],
      [0.76, 0.98],
    ].map(([x, y]) => onSide(x, y, 0.002)),
    0.008,
    c.chrome,
    6,
  );
  // タイヤの奥
  for (const w of CAR.wheels) M.cyl([w, CAR.wy, -0.55], [w, CAR.wy, -0.42], 0.375, mat('#0b0c0d', 0.9), 0.375, 30);
  M.slab(-2.0, 2.0, 0.2, 0.3, -1.6, -0.2, dark);
  // ガラス
  const pane: Mat = mat('#53707f', 0.42, 0, TEX.pane);
  for (const w of WIN) {
    const T = new Mesh();
    T.prism(w, 0, 0.001, pane);
    for (let i = 0; i < T.count; i++) {
      const x = T.data[i * FLOATS];
      const y = T.data[i * FLOATS + 1];
      T.data[i * FLOATS + 2] = onSide(x, y, -0.012)[2];
    }
    for (let i = 0; i < T.count; i++) {
      const o = i * FLOATS;
      M.vert([T.data[o], T.data[o + 1], T.data[o + 2]], [0, 0.32, 0.95], pane);
    }
  }
  const G = (t: number, s: number): V3 => {
    const x = 0.24 + (1.03 - 0.24) * t;
    let y = 1.6;
    for (let i = 0; i < 40; i++) y -= Math.max(-0.02, outer(x, y, -HW + s * 0.62)) * 0.8;
    return [x, y - 0.012, -HW + s * (0.6 + 0.05 * t)];
  };
  M.grid(
    Array.from({ length: 9 }, (_, i) => Array.from({ length: 7 }, (_, j) => G(i / 8, j / 3 - 1))),
    pane,
  );
  // 窓の縁
  const rim = mat('#1f2529', 0.45);
  for (const w of WIN)
    M.tube(
      dense([...w, w[0]], 0.03).map(([x, y]) => onSide(x, y, -0.002)),
      0.013,
      rim,
      8,
    );
  const gl = (t: number, s: number): V3 => add(G(t, s), [0, 0.014, 0]);
  const L = Array.from({ length: 15 }, (_, i) => i / 14);
  M.tube(
    [
      ...L.map((t) => gl(t, 1)),
      ...L.map((t) => gl(1, 1 - 2 * t)),
      ...L.map((t) => gl(1 - t, -1)),
      ...L.map((t) => gl(0, 2 * t - 1)),
    ],
    0.016,
    rim,
    8,
  );
  // 座席・ハンドル・運転する人
  const seat = mat('#4a4238', 0.8);
  for (const [x, z] of [
    [-0.42, -0.45],
    [-0.42, -1.3],
    [-1.28, -0.45],
    [-1.28, -1.3],
  ] as const) {
    M.sdf(
      sU(
        0.05,
        sBox([x, 0.92, z], [0.15, 0.56, 0.46], 0.06),
        sBox([x + 0.26, 0.68, z], [0.5, 0.16, 0.48], 0.06),
        sBox([x - 0.02, 1.26, z], [0.1, 0.16, 0.26], 0.045),
      ),
      [x - 0.16, 0.55, z - 0.3],
      [x + 0.6, 1.4, z + 0.3],
      0.03,
      seat,
    );
  }
  M.slab(0.55, 1.0, 0.7, 0.97, -1.6, -0.16, mat('#1b1d1f', 0.8), 0.05);
  const zs = -0.47;
  const shirt = mat('#e3dccb', 0.85);
  const H: V3 = [-0.2, 1.2, zs];
  head(M, H, [1, 0, 0]);
  const T1: V3[] = [
    [-0.24, 0.72, zs],
    [-0.24, 1.02, zs],
  ];
  skin(
    M,
    sU(
      0.08,
      sEll([-0.24, 0.86, zs], [0.12, 0.26, 0.19]),
      chain(
        [
          [-0.22, 1.05, zs + 0.17],
          [0.02, 0.88, zs + 0.2],
          [0.28, 0.98, zs + 0.13],
        ],
        [0.06, 0.048, 0.036],
      ),
    ),
    [...T1, [0.3, 0.98, zs + 0.2]],
    0.2,
    0.02,
    shirt,
  );
  M.lathe(
    [0.3, 0.98, zs],
    [0.85, 0.5, 0],
    [
      [-0.012, 0.17],
      [0, 0.182],
      [0.012, 0.17],
      [0, 0.158],
      [-0.012, 0.17],
    ],
    mat('#131415', 0.6),
    32,
  );
  M.ball([0.29, 0.99, zs + 0.15], 0.045, mat(SKIN_TONE, 0.6), 12);
  return M;
}
/** 車輪（中心が原点、手前の面が z = 0） */
export function carWheel(): Mesh {
  const M = new Mesh();
  const rub = mat('#24282b', 0.75);
  const al = mat('#c6ccd0', 0.24);
  M.lathe(
    [0, 0, -0.2],
    [0, 0, 1],
    [
      [0, 0.3],
      [0.16, 0.32],
      [0.19, 0.31],
      [0.2, 0.285],
      [0.198, 0.25],
      [0.185, 0.222],
    ],
    rub,
    72,
  );
  M.lathe(
    [0, 0, -0.2],
    [0, 0, 1],
    [
      [0.185, 0.224],
      [0.2, 0.22],
      [0.198, 0.208],
      [0.12, 0.2],
      [0.04, 0.19],
    ],
    al,
    72,
  );
  M.lathe(
    [0, 0, -0.2],
    [0, 0, 1],
    [
      [0.03, 0.2],
      [0.03, 0],
    ],
    mat('#1c1e20', 0.8),
    40,
    true,
  );
  // ブレーキの円板とキャリパ
  M.lathe(
    [0, 0, -0.16],
    [0, 0, 1],
    [
      [0, 0.155],
      [0.02, 0.155],
      [0.02, 0.07],
      [0.03, 0.06],
      [0.03, 0],
    ],
    mat('#8f9498', 0.35, 0.8),
    48,
    true,
  );
  for (let k = 0; k < 5; k++) {
    const a = (k * 2 * Math.PI) / 5 + Math.PI / 2;
    for (const s of [-1, 1]) {
      const p = (r: number, d: number, z: number): V3 => [r * Math.cos(a + d), r * Math.sin(a + d), z];
      const q = [p(0.03, s * 0.35, -0.02), p(0.11, s * 0.16, -0.012), p(0.207, s * 0.22, -0.022)];
      M.tube(q, (t) => 0.021 - 0.006 * t, al, 8);
    }
  }
  M.cyl([0, 0, -0.1], [0, 0, -0.004], 0.055, al, 0.045, 28);
  for (let k = 0; k < 5; k++) {
    const a = (k * 2 * Math.PI) / 5 + Math.PI / 2;
    M.cyl(
      [0.034 * Math.cos(a), 0.034 * Math.sin(a), -0.01],
      [0.034 * Math.cos(a), 0.034 * Math.sin(a), 0.002],
      0.007,
      mat('#2c2f31', 0.6),
      0.006,
      8,
    );
  }
  return M;
}
/* ---------- 自転車 ---------- */
export function bicycle(): Mesh {
  const M = new Mesh();
  const fr = mat('#2f8f9d', 0.18);
  const st = mat('#c9ced1', 0.22);
  const bk = mat('#17191b', 0.6);
  const RH: V3 = [-0.52, -0.01, 0];
  const FH: V3 = [0.52, -0.01, 0];
  const BB: V3 = [-0.06, -0.08, 0];
  const ST: V3 = [-0.2, 0.48, 0];
  const HT: V3 = [0.36, 0.5, 0];
  const HB: V3 = [0.4, 0.34, 0];
  const t = (a: V3, b: V3, r: number, m: Mat, r1 = r) => M.cyl(a, b, r, m, r1, 14);
  t(BB, ST, 0.017, fr);
  t(ST, HT, 0.017, fr);
  t(BB, HB, 0.021, fr);
  t(HT, HB, 0.022, fr);
  for (const z of [-0.055, 0.055]) {
    t([BB[0], BB[1], z * 0.6], [RH[0], RH[1], z], 0.011, fr);
    t([ST[0], ST[1], z * 0.3], [RH[0], RH[1], z], 0.009, fr);
    M.tube(
      [
        [HB[0], HB[1] - 0.02, z * 0.8],
        [0.44, 0.2, z],
        [FH[0], FH[1], z],
      ],
      0.012,
      bk,
      10,
    );
    M.cyl([RH[0], RH[1], z], [RH[0], RH[1], z * 1.3], 0.022, st, 0.018, 12);
    M.cyl([FH[0], FH[1], z], [FH[0], FH[1], z * 1.3], 0.022, st, 0.018, 12);
  }
  t(ST, [-0.225, 0.6, 0], 0.013, st);
  M.sdf(
    sU(0.03, sEll([-0.3, 0.625, 0], [0.1, 0.03, 0.075]), sEll([-0.18, 0.63, 0], [0.12, 0.024, 0.03])),
    [-0.45, 0.55, -0.12],
    [0, 0.7, 0.12],
    0.012,
    bk,
  );
  t(HT, [0.365, 0.6, 0], 0.014, st);
  t([0.365, 0.6, 0], [0.45, 0.63, 0], 0.014, bk);
  for (const s of [-1, 1])
    M.tube(
      [
        [0.45, 0.63, 0],
        [0.45, 0.63, s * 0.17],
        [0.5, 0.62, s * 0.205],
        [0.53, 0.56, s * 0.21],
        [0.48, 0.5, s * 0.21],
        [0.42, 0.5, s * 0.21],
      ],
      0.015,
      bk,
      10,
    );
  // クランク・チェーン・変速機
  M.lathe(
    [BB[0], BB[1], 0.045],
    [0, 0, 1],
    [
      [0, 0.075],
      [0, 0.098],
      [0.006, 0.098],
      [0.006, 0.075],
    ],
    bk,
    40,
    true,
  );
  for (let k = 0; k < 5; k++)
    t(
      [BB[0], BB[1], 0.05],
      [BB[0] + 0.085 * Math.cos(k * 1.2566), BB[1] + 0.085 * Math.sin(k * 1.2566), 0.05],
      0.008,
      bk,
    );
  M.lathe(
    [RH[0], RH[1], 0.04],
    [0, 0, 1],
    [
      [0, 0.045],
      [0.016, 0.028],
      [0.016, 0],
    ],
    st,
    26,
    true,
  );
  t([BB[0], BB[1] + 0.096, 0.048], [RH[0], RH[1] + 0.044, 0.048], 0.0055, bk);
  t([BB[0], BB[1] - 0.096, 0.048], [RH[0] + 0.03, RH[1] - 0.13, 0.048], 0.0055, bk);
  t([RH[0] + 0.005, RH[1] - 0.05, 0.05], [RH[0] + 0.03, RH[1] - 0.13, 0.05], 0.012, bk);
  const far: V3 = [-0.18, 0.04, -0.09];
  const near: V3 = [0.06, -0.2, 0.09];
  t([BB[0], BB[1], 0.06], [near[0], near[1], 0.07], 0.013, st);
  t([BB[0], BB[1], -0.06], [far[0], far[1], -0.07], 0.013, st);
  M.slab(near[0] - 0.05, near[0] + 0.05, near[1] - 0.012, near[1] + 0.012, 0.07, 0.17, bk, 0.006);
  // 乗る人
  const pant = mat('#39465a', 0.85);
  const pantF: Mat = { ...pant, c: [pant.c[0] * 0.6, pant.c[1] * 0.6, pant.c[2] * 0.6] };
  const shoe = mat('#e9e8e2', 0.6);
  const leg = (hip: V3, knee: V3, ank: V3, m: Mat) => {
    skin(M, chain([hip, knee, ank], [0.088, 0.062, 0.042]), [hip, knee, ank], 0.12, 0.017, m);
    skin(
      M,
      sU(
        0.03,
        sEll([ank[0] + 0.045, ank[1] - 0.045, ank[2]], [0.125, 0.035, 0.044]),
        sEll([ank[0] - 0.01, ank[1] - 0.01, ank[2]], [0.05, 0.05, 0.042]),
      ),
      [ank],
      0.19,
      0.013,
      shoe,
      [[(p) => ank[1] - 0.066 - p[1], mat('#2b2e31', 0.8)]],
    );
  };
  leg([-0.2, 0.67, -0.08], [0.06, 0.4, -0.09], [far[0] - 0.03, far[1] + 0.09, -0.12], pantF);
  leg([-0.2, 0.67, 0.08], [0.13, 0.33, 0.1], [near[0] - 0.05, near[1] + 0.09, 0.12], pant);
  const jac = mat('#dd8b33', 0.75);
  const sh: V3 = [0.1, 1.08, 0];
  skin(
    M,
    sU(
      0.09,
      sEll([-0.17, 0.74, 0], [0.13, 0.12, 0.15]),
      sEll([-0.06, 0.9, 0], [0.13, 0.19, 0.15]),
      sEll([0.05, 1.03, 0], [0.12, 0.12, 0.18]),
    ),
    [
      [-0.2, 0.68, 0],
      [0.12, 1.12, 0],
    ],
    0.2,
    0.018,
    jac,
    [[(p) => 0.016 - Math.abs((p[0] + 0.06) * 0.78 + (p[1] - 0.9) * 0.62), mat('#f4f1dc', 0.4)]],
  );
  for (const s of [-1, 1]) {
    const A: V3[] = [
      [sh[0], sh[1], s * 0.16],
      [0.27, 0.86, s * 0.21],
      [0.44, 0.67, s * 0.19],
    ];
    skin(M, chain(A, [0.06, 0.047, 0.034]), A, 0.09, 0.015, jac);
    M.ball([0.47, 0.655, s * 0.19], [0.045, 0.036, 0.04], mat(SKIN_TONE, 0.6), 14);
  }
  skin(
    M,
    chain(
      [
        [0.1, 1.1, 0],
        [0.17, 1.2, 0],
      ],
      [0.055, 0.05],
    ),
    [
      [0.1, 1.1, 0],
      [0.17, 1.2, 0],
    ],
    0.09,
    0.015,
    mat(SKIN_TONE, 0.6),
  );
  const hd: V3 = [0.21, 1.275, 0];
  head(M, hd, [1, -0.1, 0]);
  // ヘルメット（通気の穴の筋）
  const [cx, cy] = [hd[0] - 0.018, hd[1] + 0.045];
  const shell = sEll([cx, cy, 0], [0.148, 0.1, 0.105]);
  const slot = (p: V3) =>
    Math.min(
      0.0075 - Math.abs(Math.abs(p[2]) - 0.045),
      0.0075 - 0.0 * p[0],
      0.1 - Math.abs(p[0] - cx),
      p[1] - cy - 0.01,
    );
  skin(
    M,
    (x, y, z) => Math.max(shell(x, y, z), cy - 0.018 - y - (x - cx) * 0.1),
    [hd],
    0.2,
    0.011,
    mat('#f3f3ee', 0.2),
    [
      [slot, mat('#2a2e31', 0.6)],
      [(p) => Math.min(0.0075 - Math.abs(p[2]), 0.1 - Math.abs(p[0] - cx), p[1] - cy), mat('#2a2e31', 0.6)],
    ],
  );
  M.tube(
    [
      [hd[0] - 0.02, hd[1] + 0.02, 0.083],
      [hd[0] + 0.01, hd[1] - 0.06, 0.072],
      [hd[0] + 0.03, hd[1] - 0.115, 0.02],
    ],
    0.005,
    bk,
    6,
  );
  return M;
}
export function bikeWheel(): Mesh {
  const M = new Mesh();
  const bk = mat('#2a2e31', 0.7);
  const st = mat('#c9ced1', 0.25);
  M.lathe(
    [0, 0, 0],
    [0, 0, 1],
    [
      [-0.014, 0.318],
      [-0.012, 0.334],
      [0, 0.34],
      [0.012, 0.334],
      [0.014, 0.318],
      [0, 0.31],
      [-0.014, 0.318],
    ],
    bk,
    80,
  );
  M.lathe(
    [0, 0, 0],
    [0, 0, 1],
    [
      [-0.01, 0.298],
      [-0.012, 0.316],
      [0.012, 0.316],
      [0.01, 0.298],
      [-0.01, 0.298],
    ],
    st,
    80,
  );
  M.cyl([0, 0, -0.04], [0, 0, 0.04], 0.018, st, 0.018, 16);
  for (let k = 0; k < 32; k++) {
    const a = (k * Math.PI) / 16;
    const h = a + (k % 4 < 2 ? 0.9 : -0.9);
    const z = k % 2 ? 0.035 : -0.035;
    M.cyl(
      [0.02 * Math.cos(h), 0.02 * Math.sin(h), z],
      [0.3 * Math.cos(a), 0.3 * Math.sin(a), 0],
      0.0022,
      st,
      0.0022,
      5,
    );
  }
  M.slab(0.17, 0.21, -0.032, 0.032, 0.0, 0.02, mat('#ffb02e', 0.3), 0.008);
  M.cyl([0, 0.28, 0], [0, 0.312, 0], 0.005, bk, 0.005, 6);
  return M;
}

/* ---------- 街並み ---------- */
export interface Decals {
  cafe: readonly number[];
  drug: readonly number[];
  speed: readonly number[];
  park: readonly number[];
  time: readonly number[];
  menu: readonly number[];
}
export function street(D: Decals): Mesh {
  const M = new Mesh();
  const R = rng(21);
  const X = 7;
  const con = (c: string) => mat(c, 0.85);
  // 車道
  const road = mat('#4d5359');
  const zw = -2.35;
  const zs = -4.3;
  M.slab(-X, X, -0.2, 0, zw, 9, road);
  const line = mat('#e8e6dd', 0.7);
  M.slab(-X, X, 0, 0.003, zw + 0.42, zw + 0.55, line);
  for (let x = -X + 0.4; x < X; x += 3) M.slab(x, x + 1.5, 0, 0.003, 0.55, 0.67, line);
  // 縁石と歩道
  const gut = con('#8f9498');
  M.slab(-X, X, -0.1, 0.004, zw, zw + 0.28, gut);
  for (let x = -X; x < X; x += 0.6) M.slab(x + 0.006, x + 0.594, -0.1, 0.16, zw - 0.15, zw, con('#c2c3bf'), 0.018);
  const T = ['#a3a5a2', '#adafab', '#9b9d9b'].map((c) => con(c));
  M.slab(-X, X, -0.1, 0.138, zs - 0.3, zw - 0.14, con('#6e6a62'));
  for (let x = -X; x < X; x += 0.4)
    for (let z = zw - 0.15; z > zs - 0.2; z -= 0.4)
      M.slab(x + 0.004, x + 0.396, 0.1, 0.145, z - 0.396, z - 0.004, T[(R() * 3) | 0], 0.006);
  // 建物。1 階は店、上は窓
  const g = 0.145;
  const win = mat('#33454f', 0.05);
  const blds: [number, number, string, string, number, readonly number[] | null][] = [
    [-7, 2.7, '#c2b59c', '#5f6f7c', 0, null],
    [-4.2, 4.1, '#b9673f', '#8a4636', 1, D.cafe],
    [0, 3.5, '#d3cdbd', '#2f7d74', 0, D.drug],
    [3.6, 3.6, '#8d99a0', '#b08a3c', 1, null],
  ];
  for (const [x, w, wall, acc, brick, sign] of blds) {
    const m = mat(wall, 0.85);
    const a = mat(acc, 0.45);
    const top = g + 7;
    // 1 階の開口を残した壁
    M.slab(x, x + w, g + 2.65, top, zs - 4, zs, m);
    M.slab(x, x + 0.32, g, g + 2.65, zs - 4, zs, m);
    M.slab(x + w - 0.32, x + w, g, g + 2.65, zs - 4, zs, m);
    M.slab(x + 0.32, x + w - 0.32, g, g + 0.42, zs - 0.2, zs - 0.08, a);
    // 店の奥の壁
    M.slab(x + 0.32, x + w - 0.32, g, g + 2.65, zs - 2.6, zs - 2.5, mat('#3b4a54'));

    // 入口と窓の桟
    const n = Math.max(3, Math.round((w - 0.64) / 0.95));
    const dw = (w - 0.64) / n;
    const fr = mat('#2f3a41', 0.4);
    M.slab(x + 0.32, x + w - 0.32, g + 0.42, g + 2.65, zs - 0.15, zs - 0.145, mat('#4a6270'));
    for (let k = 0; k <= n; k++)
      M.slab(x + 0.32 + k * dw - 0.03, x + 0.32 + k * dw + 0.03, g, g + 2.65, zs - 0.2, zs - 0.06, fr, 0.008);
    M.slab(x + 0.32, x + w - 0.32, g + 2.05, g + 2.1, zs - 0.19, zs - 0.07, fr);
    const dk = n >> 1;
    M.slab(x + 0.32 + dk * dw + 0.03, x + 0.32 + (dk + 1) * dw - 0.03, g, g + 0.45, zs - 0.19, zs - 0.07, fr);
    M.cyl(
      [x + 0.32 + dk * dw + 0.13, g + 0.75, zs - 0.03],
      [x + 0.32 + dk * dw + 0.13, g + 1.35, zs - 0.03],
      0.018,
      mat('#d6d9da', 0.2),
      0.018,
      10,
    );
    // 看板
    M.slab(x + 0.1, x + w - 0.1, g + 2.68, g + 3.22, zs, zs + 0.09, a, 0.02);
    if (sign) {
      const cx = x + w / 2;
      const asp = sign === D.cafe ? 3 : 2;
      const hh = 0.36;
      M.decal(
        [cx - (asp * hh) / 2, g + 2.77, zs + 0.095],
        [cx + (asp * hh) / 2, g + 2.77, zs + 0.095],
        [cx + (asp * hh) / 2, g + 2.77 + hh, zs + 0.095],
        [cx - (asp * hh) / 2, g + 2.77 + hh, zs + 0.095],
        sign,
      );
    }
    // 日よけ
    const dep = 0.7;
    if (brick) {
      const st = (x1: number, x2: number, mm: Mat) => {
        M.quad(
          [x1, g + 2.3, zs + dep],
          [x2, g + 2.3, zs + dep],
          [x2, g + 2.66, zs + 0.02],
          [x1, g + 2.66, zs + 0.02],
          mm,
        );
        M.quad(
          [x1, g + 2.16, zs + dep],
          [x2, g + 2.16, zs + dep],
          [x2, g + 2.3, zs + dep],
          [x1, g + 2.3, zs + dep],
          mm,
        );
      };
      const k = Math.round((w - 0.5) / 0.3);
      for (let i = 0; i < k; i++)
        st(x + 0.25 + (i * (w - 0.5)) / k, x + 0.25 + ((i + 1) * (w - 0.5)) / k, i % 2 ? mat('#ece6d6', 0.8) : a);
    }
    // 上の階の窓
    for (let q = x + 0.5; q + 1.0 < x + w - 0.2; q += 1.35) {
      M.slab(q - 0.07, q + 1.02, g + 3.68, g + 3.76, zs, zs + 0.12, con('#d8d4c9'), 0.012);
      M.slab(q - 0.05, q + 1.0, g + 3.76, g + 5.1, zs, zs + 0.035, mat('#e4e2da', 0.5));
      M.slab(q, q + 0.95, g + 3.81, g + 5.05, zs, zs + 0.04, win);
      M.slab(q + 0.455, q + 0.495, g + 3.81, g + 5.05, zs, zs + 0.055, mat('#e4e2da', 0.5));
      M.slab(q, q + 0.95, g + 4.45, g + 4.48, zs, zs + 0.055, mat('#e4e2da', 0.5));
    }
  }
  // 歩道の物: 植え込みの鉢・立て看板・街路樹・電柱・標識
  const pot = (x: number, z: number, s: number) => {
    M.lathe(
      [x, g, z],
      [0, 1, 0],
      [
        [0, 0.13 * s],
        [0.3 * s, 0.18 * s],
        [0.34 * s, 0.19 * s],
        [0.34 * s, 0.16 * s],
        [0.3 * s, 0],
      ],
      mat('#b0704f', 0.8),
      26,
      true,
    );
    tree(M, R, x, g + 0.12 * s, z, 0.62 * s, '#5d8a55', 0);
  };
  const pz = zs + 0.42;
  for (const [x, s] of [
    [-3.6, 1],
    [-0.45, 1],
    [0.35, 0.9],
    [3.2, 1],
  ])
    pot(x, pz, s);
  const mx = -1.35;
  M.at({ p: (v) => v, n: (v) => v }, () => {
    const bd = mat('#5a3d28', 0.7);
    const z = pz + 0.3;
    M.quad([mx - 0.24, g, z + 0.16], [mx + 0.24, g, z + 0.16], [mx + 0.2, g + 0.85, z], [mx - 0.2, g + 0.85, z], bd);
    M.quad([mx + 0.24, g, z - 0.16], [mx - 0.24, g, z - 0.16], [mx - 0.2, g + 0.85, z], [mx + 0.2, g + 0.85, z], bd);
    M.decal(
      [mx - 0.2, g + 0.14, z + 0.142],
      [mx + 0.2, g + 0.14, z + 0.142],
      [mx + 0.175, g + 0.78, z + 0.022],
      [mx - 0.175, g + 0.78, z + 0.022],
      D.menu,
    );
  });
  // 電柱
  const ex = -3.0;
  const ez = zw - 0.45;
  M.cyl([ex, 0.1, ez], [ex, 9, ez], 0.17, con('#b5b4ac'), 0.14, 28);
  M.lathe(
    [ex, 0.9, ez],
    [0, 1, 0],
    [
      [0, 0.172],
      [0.9, 0.17],
    ],
    mat('#e0b02a', 0.6),
    28,
  );
  for (const y of [1.02, 1.28, 1.54])
    M.lathe(
      [ex, y, ez],
      [0, 1, 0],
      [
        [0, 0.174],
        [0.12, 0.174],
      ],
      mat('#24272a', 0.6),
      28,
    );
  // 標識
  const sx = 0.95;
  const pole = mat('#c9cdd0', 0.35);
  const sy = 1.95;
  M.cyl([sx, 0.1, ez], [sx, sy + 0.25, ez], 0.03, pole, 0.03, 14);
  const plate = (y: number, r: readonly number[]) => {
    M.lathe(
      [sx, y, ez + 0.035],
      [0, 0, 1],
      [
        [0, 0.225],
        [0.012, 0.225],
        [0.012, 0],
      ],
      mat('#c6202a', 0.4),
      48,
      true,
    );
    M.decal(
      [sx - 0.225, y - 0.225, ez + 0.05],
      [sx + 0.225, y - 0.225, ez + 0.05],
      [sx + 0.225, y + 0.225, ez + 0.05],
      [sx - 0.225, y + 0.225, ez + 0.05],
      r,
    );
  };
  plate(sy, D.speed);
  plate(sy - 0.48, D.park);
  M.decal(
    [sx - 0.2, sy - 0.83, ez + 0.04],
    [sx + 0.2, sy - 0.83, ez + 0.04],
    [sx + 0.2, sy - 0.71, ez + 0.04],
    [sx - 0.2, sy - 0.71, ez + 0.04],
    D.time,
  );
  return M;
}
export const BIKE_Y = BIKE.wy - BIKE.wr;
