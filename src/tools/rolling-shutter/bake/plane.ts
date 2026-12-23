import { type Mat, Mesh, mat, mirrorX, type V3, xfY } from './mesh';
import { sAnd, sBox, sCap, sCut, sEll, sHull, sU } from './sdf';

/** 地面の高さ */
const GROUND = -1.14;

const PAINT = {
  spin: mat('#d9dbd8'),
  body: mat('#e9e7df'),
  band: mat('#c4513f'),
  trim: mat('#35506e'),
  glass: mat('#22323f'),
  dark: mat('#15181b'),
  tire: mat('#25282b'),
  metal: mat('#aab1b6'),
};

/** スピナー（羽の付け根を覆う円すい） */
export function spinner(): Mesh {
  const M = new Mesh();
  const R = 0.165;
  const n = 22;
  M.lathe(
    [0, 0, -0.06],
    [0, 0, 1],
    Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      return [0.4 * t, R * Math.sqrt(Math.max(0, 1 - t ** 2.1))] as const;
    }),
    (i) => (i > n * 0.62 ? PAINT.band : PAINT.spin),
    48,
  );
  M.lathe(
    [0, 0, -0.075],
    [0, 0, 1],
    [
      [0, 0.17],
      [0.018, 0.17],
    ],
    mat('#8d9399', 0.25, 1),
    48,
  );
  return M;
}

/** 翼の断面（前の縁が z = 0、後ろが −1） */
const FOIL: readonly (readonly [number, number])[] = (() => {
  const up: [number, number][] = [];
  const lo: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const x = (1 - Math.cos((Math.PI * i) / 12)) / 2;
    const t = 0.6 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
    up.push([-x, t * 1.35 + 0.02 * Math.sin(Math.PI * x)]);
    lo.push([-x, -t * 0.75 + 0.02 * Math.sin(Math.PI * x)]);
  }
  return [...up, ...lo.reverse().slice(1, -1)];
})();
/** 翼。S は [x, y, 前縁の z, 翼弦, 厚み] */
export function wing(M: Mesh, S: readonly (readonly number[])[], m: Mat | ((i: number) => Mat)): void {
  const g = S.map(([x, y, z, c, t]) => FOIL.map(([a, b]) => [x, y + b * c * t, z + a * c] as V3));
  M.grid(g, typeof m === 'function' ? (i) => m(i) : m, true);
  const e = g[g.length - 1];
  const mm = typeof m === 'function' ? m(S.length - 2) : m;
  for (let j = 1; j < e.length - 1; j++) M.tri(e[0], e[j], e[j + 1], mm);
}
const both = (M: Mesh, f: () => void) => {
  f();
  M.at(mirrorX, f);
};

/** スピナーとプロペラを除いた機体 */
export function lightPlane(): Mesh {
  const M = new Mesh();
  const c = PAINT;
  const hull = sHull([
    [-0.1, 0.0, 0.27, 0.25, 2.3],
    [-0.16, 0.0, 0.36, 0.31, 2.4],
    [-0.32, 0.0, 0.44, 0.38, 2.6],
    [-0.7, 0.0, 0.5, 0.43, 2.7],
    [-1.35, 0.02, 0.56, 0.48, 2.6],
    [-2.2, 0.04, 0.6, 0.52, 2.5],
    [-3.4, 0.1, 0.5, 0.45, 2.3],
    [-5.4, 0.22, 0.2, 0.26, 2.1],
    [-7, 0.3, 0.05, 0.16, 2],
  ]);
  // 冷却の空気の取り入れ口（左右）と、下のあご
  // 機首の前の縁は丸める
  const nose = sHull([
    [0.2, 0.0, 0.27, 0.25, 2.3],
    [-0.1, 0.0, 0.29, 0.265, 2.3],
    [-0.16, 0.0, 0.36, 0.31, 2.4],
    [-0.32, 0.0, 0.44, 0.38, 2.6],
    [-0.7, 0.0, 0.5, 0.43, 2.7],
    [-1.35, 0.02, 0.56, 0.48, 2.6],
    [-2.2, 0.04, 0.6, 0.52, 2.5],
  ]);
  const cowl = sCut(
    0.05,
    sAnd(0.16, sU(0.1, nose, sEll([0, -0.35, -0.6], [0.17, 0.13, 0.4])), (_x, _y, z) => z + 0.09),
    sBox([0.275, 0.03, -0.12], [0.2, 0.115, 0.5], 0.05),
    sBox([-0.275, 0.03, -0.12], [0.2, 0.115, 0.5], 0.05),
    sEll([0, -0.38, -0.25], [0.1, 0.045, 0.25]),
  );
  // 上は白、下は赤。境に細い紺を引き、機首へ向けて下げる
  const edge = (p: V3) => -0.02 - 0.2 * Math.min(1, Math.max(0, -0.1 - p[2]) / 1.5);
  const low = (p: V3) => edge(p) - p[1];
  const stripe = (p: V3) => 0.018 - Math.abs(p[1] - edge(p) - 0.055);
  M.sdf(cowl, [-0.75, -0.65, -1.3], [0.75, 0.6, -0.02], 0.013, c.body, [
    [low, c.band],
    [stripe, c.trim],
  ]);
  M.sdf(hull, [-0.75, -0.65, -7.05], [0.75, 0.7, -1.28], 0.05, c.body, [
    [low, c.band],
    [stripe, c.trim],
  ]);
  // 取り入れ口の奥
  for (const s of [-1, 1]) M.ball([s * 0.265, 0.03, -0.34], [0.12, 0.1, 0.06], c.dark, 16);
  M.ball([0, -0.38, -0.42], [0.11, 0.055, 0.05], c.dark, 14);
  // 機首の留め具の線と、着陸灯
  for (const z of [-0.95]) {
    const ring: V3[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = -0.35 + (i / 40) * (Math.PI + 0.7);
      let r = 0.3;
      for (let k = 0; k < 24; k++) r -= hull(r * Math.cos(a), r * Math.sin(a), z);
      ring.push([r * Math.cos(a), r * Math.sin(a), z]);
    }
    M.tube(ring, 0.004, c.dark, 5);
  }
  // 風防と屋根
  const cabin = sHull([
    [-1.18, 0.36, 0.4, 0.05, 2.2],
    [-1.45, 0.42, 0.49, 0.2, 2.4],
    [-1.85, 0.44, 0.53, 0.38, 2.6],
    [-2.3, 0.44, 0.54, 0.43, 2.7],
    [-3.1, 0.42, 0.46, 0.36, 2.5],
    [-4.1, 0.38, 0.2, 0.1, 2.2],
  ]);
  M.sdf(cabin, [-0.7, 0.1, -4.2], [0.7, 0.95, -1.1], 0.0188, c.glass, [
    [(p) => p[1] - 0.775 + 0.05 * Math.max(0, -2.6 - p[2]), c.body],
    [(p) => 0.022 - Math.abs(p[0]) - Math.max(0, p[2] < -2 ? 1 : 0), c.body],
    [(p) => 0.045 - Math.abs(Math.abs(p[0]) - 0.36 - (0.75 - p[1]) * 0.22) - (p[2] < -2.2 ? 1 : 0), c.body],
    [(p) => 0.04 - Math.abs(p[2] + 2.25 + 0.0 * p[1]), c.body],
    [(p) => -3.3 - p[2], c.body],
  ]);
  // 主翼（低翼、上反角つき）と翼端灯
  both(M, () => {
    wing(
      M,
      [
        [0.3, -0.38, -1.42, 1.7, 1],
        [0.62, -0.34, -1.5, 1.6, 1],
        [1.6, -0.24, -1.55, 1.55, 1],
        [3.6, -0.05, -1.62, 1.45, 1],
        [4.55, 0.04, -1.68, 1.36, 1],
        [4.62, 0.05, -1.72, 1.2, 0.8],
      ],
      (i) => (i >= 3 ? c.band : c.body),
    );
    // 主脚（車輪の覆いつき）
    M.sdf(
      sU(
        0.05,
        sEll([1.32, -0.92, -1.98], [0.11, 0.17, 0.42]),
        sCap([1.32, -0.28, -1.95], [1.32, -0.9, -1.95], 0.06, 0.05),
      ),
      [1.1, -1.12, -2.5],
      [1.55, -0.2, -1.5],
      0.025,
      c.body,
      [[(p) => -0.02 - Math.abs(p[1] + 0.93) + 0.05, c.band]],
    );
    M.cyl([1.26, GROUND + 0.17, -1.95], [1.38, GROUND + 0.17, -1.95], 0.17, c.tire, 0.17, 26);
    // 水平尾翼
    wing(
      M,
      [
        [0.05, 0.36, -6.1, 0.95, 0.7],
        [1.65, 0.36, -6.2, 0.75, 0.7],
      ],
      c.body,
    );
  });
  // 垂直尾翼
  M.at(xfY(-Math.PI / 2), () =>
    M.prism(
      [
        [-7.1, 0.35],
        [-5.6, 0.42],
        [-6.35, 1.45],
        [-7.05, 1.45],
      ].map(([z, y]) => [z, y] as const),
      -0.035,
      0.035,
      c.band,
    ),
  );
  // 前脚
  M.sdf(
    sU(0.04, sEll([0, -0.9, -0.62], [0.1, 0.17, 0.36]), sCap([0, -0.4, -0.7], [0, -0.85, -0.64], 0.045, 0.04)),
    [-0.2, -1.12, -1.05],
    [0.2, -0.35, -0.2],
    0.022,
    c.body,
    [[(p) => -0.02 - Math.abs(p[1] + 0.91) + 0.05, c.band]],
  );
  M.cyl([-0.055, GROUND + 0.16, -0.6], [0.055, GROUND + 0.16, -0.6], 0.16, c.tire, 0.16, 26);
  return M;
}
/** 駐機場（舗装・線・草地） */
export function apron(): Mesh {
  const M = new Mesh();
  const con = mat('#8b9096');
  const g = GROUND;
  // 目地で区切った舗装
  for (let x = -24; x < 24; x += 4)
    for (let z = 4; z > -40; z -= 4) M.slab(x + 0.02, x + 3.98, g - 0.1, g, z - 3.98, z - 0.02, con);
  M.slab(-60, 60, g - 0.2, g - 0.03, -40, 6, mat('#55534e', 0.9));
  M.slab(-90, 90, g - 0.1, g - 0.012, -220, -40, mat('#6f8a58'));
  const yel = mat('#dcdcd6', 0.6);
  M.slab(-0.07, 0.07, g, g + 0.004, -40, 4, yel);
  M.slab(-24, 24, g, g + 0.004, -9.2, -9.06, yel);
  return M;
}
