/** イラスト: 斜め上から見た島の模型。輪郭線は引かず、面の向きで明るさを変える。水・雲・影は半透明 */
import { xorshift32 } from '@lib/num/rng';
import { Ink, type Pt } from './ink';

export const ISLAND_W = 384;
export const ISLAND_H = 288;
const W = ISLAND_W,
  H = ISLAND_H;
const [, SH, CL, W1, W2, G1, G2, G3, S1, S2, L1, L2, R1, R2, Y, D] = Array.from({ length: 16 }, (_, i) => i);
const PAL = [
  [0, 0, 0, 0],
  [22, 34, 58, 96],
  [255, 255, 255, 208],
  [92, 194, 232, 168],
  [38, 124, 196, 212],
  [158, 208, 88, 255],
  [104, 172, 72, 255],
  [52, 116, 68, 255],
  [200, 142, 92, 255],
  [138, 88, 62, 255],
  [252, 242, 222, 255],
  [208, 186, 168, 255],
  [232, 98, 72, 255],
  [172, 56, 58, 255],
  [255, 206, 84, 255],
  [48, 52, 72, 255],
] as const;

/** 1 目盛りの横の幅 [画素] */
const A = 15;
/** 床の (x, y) と高さ z を画面へ。x は右下、y は左下へ延びる */
const P = (x: number, y: number, z = 0): Pt => [192 + (x - y) * A, 80 + ((x + y) * A) / 2 - z * A];

export function island(): Uint8ClampedArray {
  const k = new Ink(W, H, PAL),
    r = xorshift32(5),
    f3 = (q: readonly (readonly [number, number, number])[], c: Parameters<Ink['poly']>[1]): void =>
      k.poly(
        q.map((v) => P(...v)),
        c,
      );
  /** 直方体。上・左・右の 3 面 */
  const box = (x: number, y: number, z: number, w: number, d: number, h: number, t: number, l: number, rt: number) => {
    const X = x + w,
      Yy = y + d,
      Z = z + h;
    f3(
      [
        [x, Yy, z],
        [X, Yy, z],
        [X, Yy, Z],
        [x, Yy, Z],
      ],
      l,
    );
    f3(
      [
        [X, y, z],
        [X, Yy, z],
        [X, Yy, Z],
        [X, y, Z],
      ],
      rt,
    );
    f3(
      [
        [x, y, Z],
        [X, y, Z],
        [X, Yy, Z],
        [x, Yy, Z],
      ],
      t,
    );
  };
  const flat = (x: number, y: number, w: number, d: number, z: number, c: number): void =>
    f3(
      [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + d, z],
        [x, y + d, z],
      ],
      c,
    );

  /* 島が浮いて落とす影 */
  k.ell(200, 264, 142, 20, SH);

  /* 土の断面。下へ行くほど細くなり、石と層が見える */
  const under = (y0: number): number =>
    1.6 +
    0.75 * Math.max(0, Math.min(1, (y0 - 5.4) / 1.2)) * (y0 > 10 ? 0 : 1) +
    0.35 * Math.sin(y0 * 2.1) +
    0.3 * Math.sin(y0 * 5.3 + 1);
  for (let i = 0; i < 80; i++) {
    const a = i / 8,
      b = (i + 1) / 8,
      e = (v: number): number => Math.min(v, 10 - v) * 0.12;
    f3(
      [
        [a, 10, 0],
        [b, 10, 0],
        [b, 10, -under(b) - e(b)],
        [a, 10, -under(a) - e(a)],
      ],
      S1,
    );
    f3(
      [
        [10, a, 0],
        [10, b, 0],
        [10, b, -under(b) - 0.2 * Math.sin(b * 3.3) - e(b)],
        [10, a, -under(a) - 0.2 * Math.sin(a * 3.3) - e(a)],
      ],
      S2,
    );
  }
  for (let i = 0; i < 46; i++) {
    const a = r() * 9.4,
      z = -0.75 - r() * 0.8,
      l = 0.2 + r() * 0.45;
    if (i % 2)
      f3(
        [
          [a, 10, z],
          [a + l, 10, z],
          [a + l, 10, z - 0.14],
          [a, 10, z - 0.14],
        ],
        i % 3 ? S2 : L2,
      );
    else
      f3(
        [
          [10, a, z],
          [10, a + l, z],
          [10, a + l, z - 0.14],
          [10, a, z - 0.14],
        ],
        i % 3 ? D : S1,
      );
  }
  /* 草の地面と、縁に垂れる草 */
  flat(0, 0, 10, 10, 0, G1);
  for (let i = 0; i < 80; i++) {
    const a = i / 8,
      t = 0.24 + 0.2 * r();
    f3(
      [
        [a, 10, 0],
        [a + 0.13, 10, 0],
        [a + 0.13, 10, -t],
        [a, 10, -t],
      ],
      G2,
    );
    f3(
      [
        [10, a, 0],
        [10, a + 0.13, 0],
        [10, a + 0.13, -t],
        [10, a, -t],
      ],
      G3,
    );
  }
  for (let i = 0; i < 90; i++) {
    const [x, y] = P(r() * 9.8 + 0.1, r() * 9.8 + 0.1);
    k.rect(Math.round(x), Math.round(y), 1, 2, G2);
    k.dot(Math.round(x) + 1, Math.round(y) + 1, G2);
  }

  /* 池: 手前の角を切り欠いた水。側面から水の中が透ける */
  const px = 6.1,
    py = 6.1,
    wz = -0.3;
  flat(px - 0.25, py - 0.25, 4.25, 4.25, 0, L1);
  flat(px, py, 4, 4, 0, S2);
  f3(
    [
      [px, py, 0],
      [10, py, 0],
      [10, py, wz],
      [px, py, wz],
    ],
    S1,
  );
  f3(
    [
      [px, py, 0],
      [px, 10, 0],
      [px, 10, wz],
      [px, py, wz],
    ],
    S2,
  );
  f3(
    [
      [px, py, wz],
      [10, py, wz],
      [10, 10, wz],
      [px, 10, wz],
    ],
    (x, y) => {
      const w = Math.sin(x * 0.16 + Math.sin(y * 0.5) * 1.6) + Math.sin(y * 0.95);
      return w > 1.55 ? CL : W1;
    },
  );
  f3(
    [
      [px, 10, wz],
      [10, 10, wz],
      [10, 10, -1.7],
      [px, 10, -1.55],
    ],
    W2,
  );
  f3(
    [
      [10, py, wz],
      [10, 10, wz],
      [10, 10, -1.7],
      [10, py, -1.55],
    ],
    W2,
  );
  for (let i = 0; i < 14; i++) {
    const a = px + 0.3 + r() * 3.3,
      z = -0.65 - r() * 0.8,
      [x, y] = i % 2 ? P(a, 10, z) : P(10, a, z);
    k.rect(Math.round(x), Math.round(y), i % 3 ? 2 : 3, i % 3 ? 2 : 3, W1);
  }
  /* 桟橋とボート */
  for (let i = 0; i < 9; i++) box(6.35 + i * 0.27, 6.75, -0.02, 0.24, 0.8, 0.1, i % 3 === 1 ? S1 : L2, S2, S2);
  const rim = (z: number, q: number): Pt[] =>
    (
      [
        [-1.25, 0],
        [-0.7, -0.48],
        [0.7, -0.48],
        [1.25, 0],
        [0.7, 0.48],
        [-0.7, 0.48],
      ] as const
    ).map(([a, b]) => P(8.35 + a * q, 8.75 + b * q, z));
  const up = rim(wz + 0.42, 1),
    low = rim(wz, 0.78);
  k.poly([up[0], up[5], up[4], up[3], low[3], low[4], low[5], low[0]], R1);
  k.poly([up[4], up[3], low[3], low[4]], R2);
  k.poly(up, L1);
  k.poly(rim(wz + 0.36, 0.8), S2);
  for (const a of [-0.45, 0.35])
    f3(
      [
        [8.35 + a, 8.4, wz + 0.4],
        [8.6 + a, 8.4, wz + 0.4],
        [8.6 + a, 9.1, wz + 0.4],
        [8.35 + a, 9.1, wz + 0.4],
      ],
      L2,
    );

  /* 戸口から延びる敷石の道 */
  for (let i = 0; i < 8; i++) {
    const y = 5.05 + i * 0.63,
      x = 3.05 + 0.35 * Math.sin(i * 0.9);
    flat(x, y, 0.95, 0.46, 0, i % 3 ? L1 : L2);
  }

  /** 針葉樹: 重なる 3 段。左が明るく右が暗い */
  const pine = (x: number, y: number, s: number): void => {
    const [cx, cy] = P(x, y);
    k.ell(cx + 9 * s, cy + 1, 13 * s, 4.6 * s, G3);
    k.poly(
      [
        [cx - 2 * s, cy - 8 * s],
        [cx, cy - 8 * s],
        [cx, cy + 1],
        [cx - 2 * s, cy],
      ],
      S1,
    );
    k.poly(
      [
        [cx, cy - 8 * s],
        [cx + 2 * s, cy - 8 * s],
        [cx + 2 * s, cy],
        [cx, cy + 1],
      ],
      S2,
    );
    for (let i = 0; i < 3; i++) {
      const b = cy - (5 + i * 9.5) * s,
        w = (13 - i * 3) * s,
        t = b - (17 - i * 1.5) * s;
      k.poly(
        [
          [cx, t],
          [cx - w, b - 1.5 * s],
          [cx - w * 0.45, b + 2.4 * s],
          [cx + w * 0.1, b + 3.4 * s],
        ],
        G2,
      );
      k.poly(
        [
          [cx, t],
          [cx - w, b - 1.5 * s],
          [cx - w * 0.62, b + 1.2 * s],
        ],
        G1,
      );
      k.poly(
        [
          [cx, t],
          [cx + w * 0.1, b + 3.4 * s],
          [cx + w * 0.62, b + 2 * s],
          [cx + w, b - 1.5 * s],
        ],
        G3,
      );
    }
  };
  /** 広葉樹: 球を寄せた樹冠 */
  const oak = (x: number, y: number, s: number): void => {
    const [cx, cy] = P(x, y);
    k.ell(cx + 9 * s, cy + 1, 18 * s, 6 * s, G3);
    k.rect(Math.round(cx) - 3, Math.round(cy - 16 * s), 3, Math.round(17 * s), S1);
    k.rect(Math.round(cx), Math.round(cy - 16 * s), 3, Math.round(17 * s), S2);
    const B = [
      [0, -36, 13],
      [-10, -25, 11.5],
      [10, -26, 11.5],
      [0, -22, 12],
    ] as const;
    for (const [c, o, q] of [
      [G3, 0, 1],
      [G2, -2.6, 0.86],
      [G1, -5, 0.58],
    ] as const)
      for (const [dx, dy, rr] of B) k.ell(cx + (dx + o) * s, cy + (dy + o) * s, rr * q * s, rr * q * s, c);
    for (const [dx, dy] of [
      [-9, -20],
      [5, -33],
      [8, -20],
      [-2, -40],
      [-13, -29],
    ] as const)
      k.rect(Math.round(cx + dx * s), Math.round(cy + dy * s), 3, 3, R1);
  };

  pine(7.5, 0.9, 1.05);
  pine(9.1, 1.4, 0.85);
  pine(0.9, 0.95, 0.8);

  /* 家 */
  const hx = 1.6,
    hX = 5.6,
    hy = 1.7,
    hY = 4.7,
    wh = 2.35,
    rz = 4.55,
    my = (hy + hY) / 2;
  f3(
    [
      [hX, hy + 0.2, 0],
      [hX + 1.9, hy + 1.2, 0],
      [hX + 1.9, hY + 0.5, 0],
      [hX, hY, 0],
    ],
    G3,
  );
  box(hx, hy, 0, hX - hx, hY - hy, wh, L1, L1, L2);
  f3(
    [
      [hX, hy, wh],
      [hX, hY, wh],
      [hX, my, rz - 0.15],
    ],
    L2,
  );
  /* 板張りの目地と土台 */
  for (let i = 1; i < 6; i++)
    f3(
      [
        [hX, hy, i * 0.4],
        [hX, hY, i * 0.4],
        [hX, hY, i * 0.4 + 0.07],
        [hX, hy, i * 0.4 + 0.07],
      ],
      S1,
    );
  f3(
    [
      [hx, hY, 0],
      [hX, hY, 0],
      [hX, hY, 0.28],
      [hx, hY, 0.28],
    ],
    L2,
  );
  f3(
    [
      [hX, hy, 0],
      [hX, hY, 0],
      [hX, hY, 0.28],
      [hX, hy, 0.28],
    ],
    D,
  );
  /* 軒の影 */
  f3(
    [
      [hx, hY, wh - 0.42],
      [hX, hY, wh - 0.42],
      [hX, hY, wh],
      [hx, hY, wh],
    ],
    L2,
  );
  const win = (x: number, z: number, w: number, h: number): void => {
    f3(
      [
        [x - 0.1, hY, z - 0.1],
        [x + w + 0.1, hY, z - 0.1],
        [x + w + 0.1, hY, z + h + 0.1],
        [x - 0.1, hY, z + h + 0.1],
      ],
      S2,
    );
    f3(
      [
        [x, hY, z],
        [x + w, hY, z],
        [x + w, hY, z + h],
        [x, hY, z + h],
      ],
      Y,
    );
    f3(
      [
        [x + w / 2 - 0.04, hY, z],
        [x + w / 2 + 0.04, hY, z],
        [x + w / 2 + 0.04, hY, z + h],
        [x + w / 2 - 0.04, hY, z + h],
      ],
      S2,
    );
    f3(
      [
        [x, hY, z + h / 2],
        [x + w, hY, z + h / 2],
        [x + w, hY, z + h / 2 + 0.08],
        [x, hY, z + h / 2 + 0.08],
      ],
      S2,
    );
    /* 窓辺の花 */
    f3(
      [
        [x - 0.15, hY + 0.15, z - 0.35],
        [x + w + 0.15, hY + 0.15, z - 0.35],
        [x + w + 0.15, hY + 0.15, z - 0.1],
        [x - 0.15, hY + 0.15, z - 0.1],
      ],
      G3,
    );
    for (let i = 0; i < 4; i++) {
      const [a, b] = P(x + 0.05 + i * 0.26, hY + 0.15, z - 0.12);
      k.rect(Math.round(a) - 1, Math.round(b) - 1, 2, 2, i % 2 ? L1 : R1);
    }
  };
  win(1.95, 0.85, 0.85, 0.9);
  win(4.4, 0.85, 0.85, 0.9);
  f3(
    [
      [3.05, hY, 0],
      [4, hY, 0],
      [4, hY, 1.75],
      [3.05, hY, 1.75],
    ],
    S2,
  );
  f3(
    [
      [3.15, hY, 0.1],
      [3.9, hY, 0.1],
      [3.9, hY, 1.65],
      [3.15, hY, 1.65],
    ],
    R2,
  );
  f3(
    [
      [3.28, hY, 1],
      [3.77, hY, 1],
      [3.77, hY, 1.5],
      [3.28, hY, 1.5],
    ],
    Y,
  );
  {
    const [a, b] = P(3.78, hY, 0.7);
    k.rect(Math.round(a), Math.round(b), 2, 2, Y);
  }
  /* 妻の窓 */
  f3(
    [
      [hX, my - 0.5, 1.1],
      [hX, my + 0.5, 1.1],
      [hX, my + 0.5, 1.95],
      [hX, my - 0.5, 1.95],
    ],
    S2,
  );
  f3(
    [
      [hX, my - 0.4, 1.2],
      [hX, my + 0.4, 1.2],
      [hX, my + 0.4, 1.85],
      [hX, my - 0.4, 1.85],
    ],
    Y,
  );
  f3(
    [
      [hX, my - 0.04, 1.2],
      [hX, my + 0.04, 1.2],
      [hX, my + 0.04, 1.85],
      [hX, my - 0.04, 1.85],
    ],
    S2,
  );
  {
    const [a, b] = P(hX, my, 3);
    k.ell(a, b, 4.5, 6, S2);
    k.ell(a, b, 3, 4.4, D);
  }
  /* 屋根: 手前の斜面に瓦の段。端に厚みを付ける */
  const e = 0.4,
    ez = wh - 0.38,
    slope = (u: number, v: number): [number, number, number] => [
      hx - e + u * (hX - hx + 2 * e),
      hY + e + v * (my - hY - e),
      ez + v * (rz - ez),
    ];
  f3(
    [
      [hX + e, hY + e, ez],
      [hX + e, my, rz],
      [hX + e, my, rz - 0.34],
      [hX + e, hY + e - 0.22, ez - 0.16],
    ],
    S2,
  );
  f3(
    [
      [hX + e, my, rz],
      [hX + e, hy - 0.15, ez + 0.36],
      [hX + e, hy + 0.05, ez + 0.16],
      [hX + e, my, rz - 0.34],
    ],
    S2,
  );
  for (let i = 0; i < 9; i++) {
    const v = i / 9;
    f3([slope(0, v), slope(1, v), slope(1, v + 1 / 9), slope(0, v + 1 / 9)], R1);
    f3([slope(0, v), slope(1, v), slope(1, v + 0.022), slope(0, v + 0.022)], R2);
    for (let j = 0; j < 14; j++) {
      const u = (j + (i % 2 ? 0.5 : 0)) / 14;
      f3([slope(u, v), slope(u + 0.012, v), slope(u + 0.012, v + 1 / 9), slope(u, v + 1 / 9)], R2);
    }
  }
  f3([slope(0, 0.965), slope(1, 0.965), slope(1, 1), slope(0, 1)], L2);
  box(2.4, 2.75, 3.4, 0.6, 0.6, 1.75, D, S1, S2);
  box(2.32, 2.67, 5.1, 0.76, 0.76, 0.18, L2, L1, L2);
  /* 煙 */
  for (const [dx, dy, q] of [
    [1, -7, 3.4],
    [6, -15, 4.8],
    [14, -23, 6.2],
  ] as const) {
    const [a, b] = P(2.7, 3.05, 5.3);
    k.ell(a + dx, b + dy, q, q * 0.85, CL);
  }

  oak(8.3, 4.2, 1.05);
  pine(0.9, 6.7, 0.95);
  /* 花壇と柵 */
  for (let i = 0; i < 26; i++) {
    const [x, y] = P(4.6 + r() * 1.1, 6.4 + r() * 3.2);
    k.rect(Math.round(x), Math.round(y), 1, 3, G3);
    k.rect(Math.round(x) - 1, Math.round(y) - 1, 3, 2, [R1, L1, Y][i % 3]);
  }
  for (let i = 0; i < 6; i++) {
    const y = 5.6 + i * 0.75;
    if (i < 5) {
      box(1.9, y, 0.28, 0.08, 0.75, 0.1, L1, L1, L2);
      box(1.9, y, 0.58, 0.08, 0.75, 0.1, L1, L1, L2);
    }
    box(1.86, y, 0, 0.16, 0.16, 0.85, L1, L1, L2);
  }
  pine(0.95, 8.8, 0.72);

  /* 気球 */
  const gx = 322,
    gy = 46;
  k.ell(gx, gy, 27, 28, (x, y) => {
    const u = (x - gx) / (27 * Math.sqrt(Math.max(0.02, 1 - ((y - gy) / 28) ** 2))),
      s = Math.floor((Math.asin(Math.max(-1, Math.min(1, u))) / Math.PI + 0.5) * 6);
    return s % 2 ? (u > 0.35 ? L2 : L1) : u > 0.35 ? R2 : R1;
  });
  k.poly(
    [
      [gx - 21, gy + 17],
      [gx + 21, gy + 17],
      [gx + 7, gy + 36],
      [gx - 7, gy + 36],
    ],
    (x, y) => {
      const t = (y - gy - 17) / 19,
        u = (x - gx) / (21 - 14 * t),
        s = Math.floor((Math.asin(Math.max(-1, Math.min(1, u))) / Math.PI + 0.5) * 6);
      return s % 2 ? (u > 0.35 ? L2 : L1) : u > 0.35 ? R2 : R1;
    },
  );
  k.line(gx - 6, gy + 36, gx - 5, gy + 46, 1.2, S1);
  k.line(gx + 6, gy + 36, gx + 5, gy + 46, 1.2, S1);
  k.rect(gx - 6, gy + 45, 7, 9, S1);
  k.rect(gx + 1, gy + 45, 5, 9, S2);
  k.rect(gx - 7, gy + 44, 14, 2, L2);

  /* 雲 */
  const cloud = (x: number, y: number, s: number): void =>
    k.shade(x - 40 * s, y - 30 * s, x + 44 * s, y, (a, b) =>
      (
        [
          [-22, -8, 9],
          [-8, -14, 13],
          [9, -11, 11],
          [23, -7, 8],
        ] as const
      ).some(([dx, dy, q]) => Math.hypot(a - x - dx * s, b - y - dy * s) < q * s) ||
      (b > y - 9 * s && Math.abs(a - x) < 24 * s)
        ? CL
        : -1,
    );
  cloud(62, 72, 1.25);
  cloud(262, 34, 0.8);
  return k.rgba();
}
