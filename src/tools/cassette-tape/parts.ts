/** デッキとカセットの部品の形。単位は mm。X は右、Y は上、Z は手前。原点は 2 つのハブの真ん中 */
import type { V } from './mat';
import { lathe, tube } from './shape';

/** ハブの間隔・巻きの半径・テープの通る所 */
export const HUB = 21.25,
  R_SUP = 18,
  R_TAKE = 20.8,
  R_HUB = 11,
  PATH_Z = 31.4,
  MID = 4.35,
  HALF = 1.9,
  CAP_X = 21,
  ERASE_X = -20,
  ROLL: [number, number] = [43.6, 27.2],
  ROLL_R = 3.1;
type P = [number, number];

/** 平らな形を、y0 から y1 まで立ち上げる。上の縁を b だけ落とす */
function prism(p: P[], y0: number, y1: number, b = 0.25): number[] {
  const o: number[] = [],
    n = p.length,
    area = p.reduce((a, q, i) => a + q[0] * p[(i + 1) % n][1] - p[(i + 1) % n][0] * q[1], 0),
    dir = area > 0 ? 1 : -1,
    nor = (i: number): P => {
      const a = p[(i + n) % n],
        c = p[(i + 1 + n) % n],
        l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      return [(dir * (c[1] - a[1])) / l, (-dir * (c[0] - a[0])) / l];
    },
    /* 頂点の向き。なめらかな所は平均、角は面の向き */
    vn = (i: number, side: 0 | 1): P => {
      const a = nor(i - 1),
        c = nor(i),
        d = a[0] * c[0] + a[1] * c[1];
      if (d < 0.8) return side ? c : a;
      const l = Math.hypot(a[0] + c[0], a[1] + c[1]);
      return [(a[0] + c[0]) / l, (a[1] + c[1]) / l];
    },
    inn = p.map((q, i): P => {
      const a = nor(i - 1),
        c = nor(i),
        d = 1 + a[0] * c[0] + a[1] * c[1];
      return [q[0] - (b * (a[0] + c[0])) / d, q[1] - (b * (a[1] + c[1])) / d];
    });
  const quad = (A: V, B: V, C: V, D: V, na: V, nb: V, nc: V, nd: V) => {
    for (const [v, m] of [
      [A, na],
      [B, nb],
      [C, nc],
      [A, na],
      [C, nc],
      [D, nd],
    ] as const)
      o.push(...v, ...m);
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      a = vn(i, 1),
      c = vn(j, 0),
      s = Math.SQRT1_2,
      A: V = [a[0], 0, a[1]],
      C: V = [c[0], 0, c[1]],
      A2: V = [a[0] * s, s, a[1] * s],
      C2: V = [c[0] * s, s, c[1] * s],
      t = b > 0 ? y1 - b : y1;
    quad([p[i][0], y0, p[i][1]], [p[i][0], t, p[i][1]], [p[j][0], t, p[j][1]], [p[j][0], y0, p[j][1]], A, A, C, C);
    if (b > 0)
      quad(
        [p[i][0], t, p[i][1]],
        [inn[i][0], y1, inn[i][1]],
        [inn[j][0], y1, inn[j][1]],
        [p[j][0], t, p[j][1]],
        A2,
        A2,
        C2,
        C2,
      );
  }
  const q = b > 0 ? inn : p,
    cx = q.reduce((a, v) => a + v[0], 0) / n,
    cz = q.reduce((a, v) => a + v[1], 0) / n;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    o.push(cx, y1, cz, 0, 1, 0, q[i][0], y1, q[i][1], 0, 1, 0, q[j][0], y1, q[j][1], 0, 1, 0);
  }
  return o;
}
const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, b = 0.25): number[] =>
  prism(
    [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ],
    y0,
    y1,
    b,
  );
const at = (d: number[], x: number, y: number, z: number): number[] =>
  d.map((v, i) => v + (i % 6 === 0 ? x : i % 6 === 1 ? y : i % 6 === 2 ? z : 0));
const turn = (d: number[], a: number): number[] => {
  const o = d.slice(),
    c = Math.cos(a),
    s = Math.sin(a);
  for (let i = 0; i < d.length; i += 3) {
    o[i] = d[i] * c - d[i + 2] * s;
    o[i + 2] = d[i] * s + d[i + 2] * c;
  }
  return o;
};
/** テープの通り道。円の接線でつなぎ、内側から見て反時計回りに進む */
export function path(rs = R_SUP, rt = R_TAKE): P[] {
  const out: P[] = [];
  /* 円 a の外側から円 b の外側へ引く接線（どちらも同じ側） */
  const tan = (a: P, ra: number, b: P, rb: number, side: number): [P, P] => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      d = Math.hypot(dx, dz),
      th = Math.atan2(dz, dx),
      f = Math.acos((ra - rb) / d) * side;
    return [
      [a[0] + ra * Math.cos(th + f), a[1] + ra * Math.sin(th + f)],
      [b[0] + rb * Math.cos(th + f), b[1] + rb * Math.sin(th + f)],
    ];
  };
  const L: P = [-HUB, 0],
    R: P = [HUB, 0],
    l: P = [-ROLL[0], ROLL[1]],
    r: P = [ROLL[0], ROLL[1]],
    [a0, a1] = tan(L, rs, l, ROLL_R, 1),
    [b0, b1] = tan(r, ROLL_R, R, rt, 1);
  out.push(a0, a1);
  const g0 = Math.atan2(a1[1] - l[1], a1[0] - l[0]),
    g1 = Math.PI / 2;
  const arc = (c: P, q: number, f: number, t: number) => {
    for (let i = 1; i <= 8; i++)
      out.push([c[0] + q * Math.cos(f + ((t - f) * i) / 8), c[1] + q * Math.sin(f + ((t - f) * i) / 8)]);
  };
  arc(l, ROLL_R, g0, g1);
  /* 消去ヘッドと録音再生ヘッドが、テープを内側へ少し押す */
  const zb = ROLL[1] + ROLL_R;
  for (const [x, z] of [
    [ERASE_X - 7, zb],
    [ERASE_X - 3, zb - 0.4],
    [ERASE_X + 3, zb - 0.4],
    [-7, zb - 0.75],
    [-3, zb - 1.15],
    [0, zb - 1.25],
    [3, zb - 1.15],
    [7, zb - 0.75],
    [CAP_X - 1, zb],
    [CAP_X + 2, zb],
  ] as P[])
    out.push([x, z]);
  out.push([r[0], zb]);
  const h1 = Math.atan2(b0[1] - r[1], b0[0] - r[0]);
  arc(r, ROLL_R, Math.PI / 2, h1);
  out.push(b1);
  return out;
}
export const FACE = ROLL[1] + ROLL_R;
/** 立てた細いテープ */
function ribbon(p: P[], y0: number, y1: number, th = 0.12): number[] {
  const o: number[] = [];
  const nor = p.map((_, i): P => {
    const a = p[Math.max(0, i - 1)],
      b = p[Math.min(p.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  for (let i = 0; i + 1 < p.length; i++)
    for (const s of [-1, 1]) {
      const e = (j: number, y: number) => [
        p[j][0] + (nor[j][0] * th * s) / 2,
        y,
        p[j][1] + (nor[j][1] * th * s) / 2,
        nor[j][0] * s,
        0,
        nor[j][1] * s,
      ];
      o.push(...e(i, y0), ...e(i, y1), ...e(i + 1, y1), ...e(i, y0), ...e(i + 1, y1), ...e(i + 1, y0));
      const t = (j: number, k: number) => [
        p[j][0] + (nor[j][0] * th * k) / 2,
        y1,
        p[j][1] + (nor[j][1] * th * k) / 2,
        0,
        1,
        0,
      ];
      if (s > 0) o.push(...t(i, -1), ...t(i, 1), ...t(i + 1, 1), ...t(i, -1), ...t(i + 1, 1), ...t(i + 1, -1));
    }
  return o;
}
const ring = (r0: number, r1: number, y0: number, y1: number, n = 96): number[] =>
  lathe(
    [
      [r0, y0],
      [r1, y0],
      [r1, y0],
      [r1, y1 - 0.15],
      [r1 - 0.15, y1],
      [r0 + 0.15, y1],
      [r0, y1 - 0.15],
      [r0, y1 - 0.15],
      [r0, y0],
    ],
    n,
  );
const rounded = (w: number, d: number, r: number): P[] =>
  Array.from({ length: 28 }, (_, i) => {
    const c = Math.floor(i / 7),
      a = ((c + (i % 7) / 6) * Math.PI) / 2,
      sx = c === 0 || c === 3 ? 1 : -1,
      sz = c < 2 ? 1 : -1;
    return [sx * (w / 2 - r) + Math.cos(a) * r, sz * (d / 2 - r) + Math.sin(a) * r];
  });

export type Name =
  | 'deck'
  | 'floor'
  | 'wall'
  | 'liner'
  | 'screws'
  | 'pack1'
  | 'pack2'
  | 'hub'
  | 'spindle'
  | 'tape'
  | 'roller'
  | 'pin'
  | 'felt'
  | 'spring'
  | 'shield'
  | 'base'
  | 'can'
  | 'epoxy'
  | 'erase'
  | 'eraseCan'
  | 'rubber'
  | 'core'
  | 'arm'
  | 'capstan'
  | 'collar'
  | 'bolts'
  | 'wires'
  | 'guide';

export function parts(): Record<Name, number[]> {
  const Z0 = -29,
    Z1 = 34.8,
    X = 50.2,
    W = 1.5,
    H = MID,
    cz = (Z0 + Z1) / 2;
  const lead = path();
  const head: P[] = [];
  /* 録音再生ヘッドの金属のケース。テープに当たる面はゆるい曲面 */
  const fz = FACE - 1.25 + 0.08;
  for (let i = 0; i <= 16; i++) {
    const u = (i / 16) * 2 - 1;
    head.push([u * 5.6, fz + 1.9 * Math.abs(u) ** 2.4]);
  }
  head.push([6.2, fz + 4], [6.2, fz + 11.5], [-6.2, fz + 11.5], [-6.2, fz + 4]);
  const er: P[] = [];
  for (let i = 0; i <= 10; i++) {
    const u = (i / 10) * 2 - 1;
    er.push([ERASE_X + u * 3.2, FACE - 0.4 + 0.08 + 1.1 * u * u]);
  }
  er.push([ERASE_X + 3.4, FACE + 8], [ERASE_X - 3.4, FACE + 8]);
  const teeth = Array.from({ length: 6 }, (_, i) =>
    turn(box(3.9, 5.6, -0.7, 0.7, MID - 2.4, MID + 2.2, 0.2), (i * Math.PI) / 3),
  ).flat();
  const fins = Array.from({ length: 3 }, (_, i) =>
    turn(box(0, 3.4, -0.55, 0.55, -1, MID + 2.6, 0.3), (i * Math.PI * 2) / 3 + 0.5),
  ).flat();
  const wall = [
    box(-X + 1, X - 1, Z0, Z0 + W, 0.5, H),
    box(-X, -X + W, Z0 + 1, Z1 - 1, 0.5, H),
    box(X - W, X, Z0 + 1, Z1 - 1, 0.5, H),
    /* 手前の壁。ヘッドとローラーの入る所は開いている */
    ...[
      [-X + 1, -31],
      [-12.2, -9.4],
      [9.4, 12.2],
      [31, X - 1],
    ].map(([a, b]) => box(a, b, Z1 - W, Z1, 0.5, H)),
    /* 中の仕切り */
    ...[
      [-9.4, 1],
      [9.4, 1],
    ].map(([x]) => box(x - 0.6, x + 0.6, 24.6, 28, 0.5, H)),
    box(-9.4, 9.4, 23.4, 24.6, 0.5, H),
    ...[-1, 1].map((s) => box(s * 30 - 0.6, s * 30 + 0.6, 22, 27.5, 0.5, H)),
  ].flat();
  const post = (x: number, z: number, r: number, y: number) =>
    at(
      lathe(
        [
          [r, 0],
          [r, y - 0.2],
          [r - 0.2, y],
          [0, y],
        ],
        24,
      ),
      x,
      0,
      z,
    );
  const holes: P[] = [
    [-46, -25],
    [46, -25],
    [-46, 31],
    [46, 31],
    [0, 20.5],
  ];
  const bolts = [
    [-10.6, fz + 9.4],
    [10.6, fz + 9.4],
  ] as P[];
  return {
    deck: prism(rounded(420, 360, 8), -6, -1.6, 0),
    floor: prism(
      rounded(X * 2, Z1 - Z0, 3).map(([a, b]): P => [a, b + cz]),
      -0.8,
      0.9,
      0.3,
    ),
    wall,
    liner: prism(
      rounded(93, 50, 6).map(([a, b]): P => [a, b - 2.4]),
      0.9,
      1.5,
      0,
    ),
    screws: holes.flatMap(([x, z]) => post(x, z, 2.5, H + 0.05)),
    pack1: ring(R_HUB, R_SUP, MID - HALF, MID + HALF, 128),
    pack2: ring(R_HUB, R_TAKE, MID - HALF, MID + HALF, 128),
    hub: [...ring(5.4, R_HUB - 0.05, MID - 2.3, MID + 2.2, 96), ...teeth],
    spindle: [
      ...at(
        lathe(
          [
            [2.6, 0],
            [2.6, 8.2],
            [1.6, 9.6],
            [0, 9.8],
          ],
          32,
        ),
        0,
        -1.6,
        0,
      ),
      ...fins,
    ],
    tape: ribbon(lead, MID - HALF, MID + HALF),
    roller: ring(1.1, ROLL_R - 0.08, MID - 2.2, MID + 2.1, 48),
    pin: lathe(
      [
        [1.0, 0.5],
        [1.0, MID + 2.5],
        [0.7, MID + 2.9],
        [0, MID + 2.9],
      ],
      24,
    ),
    felt: box(-2.6, 2.6, FACE - 1.35 - 1.7, FACE - 1.35, MID - 1.9, MID + 1.9, 0.3),
    spring: ribbon(
      [
        [-9, FACE - 3.4],
        [-6, FACE - 3.9],
        [-2.6, FACE - 3.1],
        [2.6, FACE - 3.1],
        [6, FACE - 3.9],
        [9, FACE - 3.4],
      ],
      MID - 1.7,
      MID + 1.7,
      0.25,
    ),
    shield: [
      box(-8.4, 8.4, 25.1, 25.5, 0.9, MID + 2.4, 0.1),
      box(-8.4, -8, 25.1, 27.6, 0.9, MID + 2.4, 0.1),
      box(8, 8.4, 25.1, 27.6, 0.9, MID + 2.4, 0.1),
    ].flat(),
    base: prism(
      [
        [-34, 37.5],
        [34, 37.5],
        [34, 58],
        [24, 66],
        [-24, 66],
        [-34, 58],
      ],
      -1.6,
      0.4,
      0.3,
    ),
    can: prism(head, 0.4, MID + 2.9, 0.5),
    epoxy: box(-5, 5, fz + 11.4, fz + 11.9, 1.2, MID + 2.3, 0.2),
    erase: prism(er, 0.4, MID + 3.6, 0.3),
    eraseCan: box(ERASE_X - 3.8, ERASE_X + 3.8, FACE + 4.6, FACE + 8.6, 0.4, MID + 3.8, 0.3),
    rubber: lathe(
      [
        [0, MID - 4],
        [6.2, MID - 4],
        [6.5, MID - 3.7],
        [6.5, MID + 3.7],
        [6.2, MID + 4],
        [6.2, MID + 4],
        [3.3, MID + 4],
      ],
      72,
    ),
    core: lathe(
      [
        [3.3, MID + 3.2],
        [3.3, MID + 4.1],
        [2.9, MID + 4.4],
        [1.4, MID + 4.4],
        [1.4, MID + 4.4],
        [1.4, MID + 5.6],
        [1.1, MID + 5.9],
        [0, MID + 5.9],
      ],
      40,
    ),
    arm: [
      box(CAP_X - 2.4, CAP_X + 2.4, FACE + 5, FACE + 22, MID + 4.9, MID + 5.7, 0.2),
      box(CAP_X - 2.4, CAP_X + 2.4, FACE + 19.5, FACE + 22, 0.4, MID + 5.7, 0.2),
    ].flat(),
    capstan: lathe(
      [
        [1.0, -1.6],
        [1.0, MID + 7.4],
        [0.8, MID + 7.7],
        [0, MID + 7.7],
      ],
      32,
    ),
    collar: lathe(
      [
        [3.2, -1.6],
        [3.2, 0.2],
        [2.9, 0.6],
        [0, 0.6],
      ],
      40,
    ),
    bolts: bolts.flatMap(([x, z]) =>
      at(
        [
          ...lathe(
            [
              [2.1, 0.4],
              [2.1, MID + 1.4],
              [2.1, MID + 1.4],
              [2.6, MID + 1.4],
              [2.6, MID + 2.7],
              [2.4, MID + 2.9],
              [0, MID + 2.9],
            ],
            32,
          ),
        ],
        x,
        0,
        z,
      ),
    ),
    guide: [
      box(6.1, 13.4, fz + 5.6, fz + 12.4, 0.4, 1.4, 0.2),
      box(-13.4, -6.1, fz + 5.6, fz + 12.4, 0.4, 1.4, 0.2),
    ].flat(),
    wires: [-3, -1, 1, 3].flatMap((x, i) =>
      tube(
        Array.from({ length: 15 }, (_, k): V => {
          const u = k / 14;
          return [x + (i - 1.5) * 1.1 * u + 9 * u * u, 3 + 1.6 * Math.sin(u * 3) - 3.2 * u, fz + 11.8 + 24 * u];
        }),
        0.55,
        10,
      ),
    ),
  };
}
