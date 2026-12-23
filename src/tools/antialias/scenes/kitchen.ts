/**
 * 場面「朝の台所」。ステンレスのやかん・銅の鍋・ボウルが、左の窓と、揺れるつり下げ灯を映す。
 * 右の水切りの溝に、灯りの細い光がいくつも並ぶ。長さは m。目の高さは台から 0.42 m
 */

import type { RGB, Scene } from '../methods';
import { bakeTex, clamp01, mix, noise, noiseAt, noiseLerp, sstep, TAU, type Tex } from './bake';
import {
  type Body,
  bakeBody,
  type Cam,
  type Gloss,
  lathe,
  norm,
  oval,
  type Prim,
  type Swing,
  swing,
  tube,
  unswing,
  type V3,
} from './metal-kit';

interface MetalSt {
  /** カメラの横の位置 [m] */
  cx: number;
  /** 灯りの位置 [m]（台の上の面が高さ 0） */
  l: V3;
  /** 灯りの傾き */
  sw: Swing;
  /** 物ごとの灯りの向き。状態ごとに 1 回だけ作る */
  dir?: V3[];
}

export function kitchen(): Scene<MetalSt> {
  const cam: Cam = { eye: 0.42, hz: 46, f: 200 },
    HZ = cam.hz,
    F = cam.f,
    KZ = F * cam.eye,
    /** 奥の壁の奥行きと、壁に付けた横棒の高さ */
    WZ = 1.6,
    RAIL_H = 0.52,
    LAMP_Z = 1.12;
  const I = { WALL: 1, COUNTER: 2, GROOVE: 3, B0: 10 };
  const yOf = (z: number) => HZ + KZ / z,
    WY = yOf(WZ);
  const sh = (z: number, st: MetalSt) => (-F * st.cx) / z;
  /** 水切りの溝: 横と奥行きの範囲 [m] と、溝の間隔 */
  const GX0 = 0.29,
    GX1 = 0.79,
    GZ0 = 0.5,
    GZ1 = 1.3,
    GP = 0.024;

  /* ---------- 動かない光 ---------- */
  /* 素材: 0 ステンレス、1 銅、2 黒い樹脂、3 レモン、4 灯りのかさ、5 電球、6 真ちゅう、7 曇った銅、8 曇ったステンレス */
  const GLOSS: Gloss[] = [
    { kd: 0.05, ks: 1.25, ex: 420, tint: [1, 0.97, 0.9] },
    { kd: 0.16, ks: 1.05, ex: 260, tint: [1, 0.78, 0.6] },
    { kd: 0.02, ks: 0.5, ex: 140, tint: [1, 0.95, 0.88] },
    { kd: 0.14, ks: 0.35, ex: 40, tint: [1, 0.95, 0.8] },
    { kd: 0, ks: 0, ex: 1, tint: [1, 1, 1] },
    { kd: 0, ks: 0, ex: 1, tint: [1, 1, 1] },
    { kd: 0.12, ks: 1, ex: 240, tint: [1, 0.86, 0.55] },
    { kd: 0.2, ks: 0.4, ex: 40, tint: [1, 0.76, 0.58] },
    { kd: 0.12, ks: 0.6, ex: 60, tint: [1, 0.97, 0.9] },
  ];
  const TINT: Record<number, RGB> = {
    0: [0.93, 0.95, 0.97],
    1: [1, 0.62, 0.43],
    6: [0.98, 0.78, 0.42],
    8: [0.86, 0.89, 0.92],
  };
  /** 物の足もと（X・高さ・奥行き・半径）。台に落とす影に使う */
  const BLOBS: readonly (readonly [number, number, number, number])[] = [
    [-0.24, 0.08, 0.96, 0.1],
    [0.13, 0.07, 1.16, 0.105],
    [-0.02, 0.04, 0.74, 0.05],
    [-0.44, 0.045, 0.82, 0.07],
  ];
  /** 位置 P から向き R に見える部屋の色 */
  const room = (P: V3, R: V3): RGB => {
    if (R[1] < -0.02) {
      /* 台の面 */
      const t = -P[1] / R[1],
        x = P[0] + R[0] * t,
        z = P[2] + R[2] * t;
      if (z > 0.42 && z < WZ) {
        const near = sstep(0, 0.16, t),
          s = (0.42 + 0.22 * sstep(0.3, -0.9, x)) * (0.5 + 0.5 * near);
        return [s * 1.02, s, s * 0.98];
      }
      if (z <= 0.42) return mix([0.46, 0.44, 0.43], [0.25, 0.21, 0.2], sstep(0.42, 0, z));
    }
    if (R[0] < -0.05) {
      /* 左の窓: 十字の桟と、外の空・木立 */
      const t = (-1.25 - P[0]) / R[0],
        y = P[1] + R[1] * t,
        z = P[2] + R[2] * t;
      if (y > 0.12 && y < 1.15 && z > -0.95 && z < 0.95) {
        const u = (z + 0.95) / 1.9,
          v = (y - 0.12) / 1.03;
        if (Math.abs(u - 0.5) < 0.022 || Math.abs(v - 0.55) < 0.03 || u < 0.035 || u > 0.965 || v < 0.05 || v > 0.95)
          return [0.5, 0.46, 0.42];
        const tree = 0.34 + 0.07 * Math.sin(z * 9) + 0.04 * Math.sin(z * 23);
        return v < tree ? [0.62, 0.72, 0.5] : mix([0.98, 0.95, 0.86], [0.8, 0.91, 1], sstep(tree, 1, v));
      }
      if (y > 0) return [0.44, 0.39, 0.34];
    }
    if (R[2] > 0.05) {
      /* 奥のタイルの壁 */
      const t = (WZ - P[2]) / R[2],
        y = P[1] + R[1] * t;
      if (y > 0 && y < 1.4) return [0.6, 0.61, 0.6];
    }
    /* 部屋の手前: 下は暗い棚、上は明るい天井 */
    return R[1] < 0.1
      ? mix([0.29, 0.24, 0.21], [0.42, 0.36, 0.31], clamp01(R[1] * 4 + 0.6))
      : mix([0.42, 0.36, 0.31], [0.7, 0.66, 0.6], sstep(0.1, 0.9, R[1]));
  };
  /** 窓からの光の向き */
  const WIN = norm(-0.86, 0.5, -0.28);
  const look = (P: V3, n: V3, R: V3, mat: number): RGB => {
    const nd = clamp01(0.5 + 0.5 * (n[0] * WIN[0] + n[1] * WIN[1] + n[2] * WIN[2])),
      e = room(P, R),
      ao = 0.45 + 0.55 * sstep(0, 0.035, P[1]);
    switch (mat) {
      case 0:
      case 1:
      case 6: {
        const t = TINT[mat],
          d = mat ? 0.2 * nd * nd : 0,
          v = 1 + n[2],
          rim = mat ? 0.1 * v * v : 0.16 * v * v * v;
        return [
          ((e[0] * 0.95 + d) * t[0] + rim) * ao,
          ((e[1] * 0.95 + d) * t[1] + rim) * ao,
          ((e[2] * 0.95 + d) * t[2] + rim) * ao,
        ];
      }
      case 8: {
        const s = 0.24 + 0.5 * nd * nd;
        return [(s + 0.24 * e[0]) * 0.94 * ao, (s + 0.24 * e[1]) * 0.96 * ao, (s + 0.24 * e[2]) * 0.98 * ao];
      }
      case 2: {
        const s = 0.05 + 0.12 * nd * nd;
        return [s + 0.13 * e[0], s + 0.13 * e[1], s + 0.13 * e[2]];
      }
      case 3: {
        const s = (0.34 + 0.72 * nd * nd) * ao;
        return [0.98 * s + 0.05 * e[0], 0.79 * s + 0.05 * e[1], 0.18 * s + 0.04 * e[2]];
      }
      case 4: {
        /* ほうろうのかさ: 外は深い緑、内側は電球で明るい */
        if (n[1] < -0.05) return [1, 0.9, 0.68];
        const s = 0.24 + 0.62 * nd * nd;
        return [0.2 * s + 0.16 * e[0], 0.46 * s + 0.16 * e[1], 0.4 * s + 0.16 * e[2]];
      }
      case 5:
        return [1, 0.97, 0.86];
      default: {
        const q = 0.26 + 0.6 * nd * nd,
          v = 1 + n[2],
          rim = 0.2 * v * v;
        return [0.86 * q + 0.2 * e[0] + rim, 0.5 * q + 0.14 * e[1] + rim * 0.7, 0.34 * q + 0.1 * e[2] + rim * 0.5];
      }
    }
  };

  /* ---------- 物 ---------- */
  function bodies(): Body[] {
    const out: Body[] = [];
    const add = (z: number, p: V3, box: [number, number, number, number], prims: Prim[], sc = 4.5) =>
      out.push(bakeBody(cam, z, p, box, sc, prims, GLOSS, look));
    /** 位置 (X, z) に置いた物の画面の範囲 */
    const box = (X: number, z: number, w: number, h: number, l = w): [number, number, number, number] => {
      const k = F / z,
        x = 160 + X * k,
        y = yOf(z);
      return [x - l * k, y - h * k - 3, x + w * k, y + 0.12 * k];
    };
    const arc = (n: number, f: (u: number) => V3): V3[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));

    /* つり下げ灯。電線はかさの上から画面の外へ */
    {
      const y = 0.545,
        r = 0.115;
      add(
        LAMP_Z,
        [0, y, LAMP_Z],
        [160 - 26, -2, 160 + 26, 36],
        [
          lathe(
            1,
            4,
            0,
            LAMP_Z,
            [
              [y, r],
              [y + 0.012, r * 0.985],
              [y + 0.035, r * 0.86],
              [y + 0.055, r * 0.6],
              [y + 0.068, r * 0.3],
              [y + 0.076, 0.022],
              [y + 0.1, 0.02],
            ],
            { open: false },
          ),
          tube(
            3,
            5,
            [
              [0, y + 0.004, LAMP_Z],
              [0, y + 0.0041, LAMP_Z],
            ],
            0.03,
          ),
          lathe(
            4,
            4,
            0,
            LAMP_Z,
            [
              [y - 0.004, r * 1.02],
              [y + 0.004, r * 1.02],
            ],
            { smooth: false },
          ),
        ],
      );
    }
    /* 小さなボウルを手前に。中が見える */
    {
      const X = -0.02,
        z = 0.74,
        q: [number, number][] = [
          [0, 0.03],
          [0.004, 0.036],
          [0.014, 0.053],
          [0.034, 0.071],
          [0.056, 0.08],
          [0.066, 0.082],
          [0.07, 0.085],
        ];
      add(z, [X, 0.05, z], box(X, z, 0.095, 0.115), [lathe(1, 0, X, z, q, { open: true })]);
    }
    /* レモン 2 つ */
    {
      const z = 0.8;
      /* 実と、両端の小さな出っぱり */
      const lemon = (id: number, X: number, Z: number, a: number): Prim[] => [
        oval(id, 3, [X, 0.03, Z], a, 0.041, 0.03),
        tube(
          id,
          3,
          [
            [X - 0.042 * Math.cos(a), 0.03, Z - 0.042 * Math.sin(a)],
            [X + 0.042 * Math.cos(a), 0.03, Z + 0.042 * Math.sin(a)],
          ],
          0.008,
        ),
      ];
      add(z, [-0.46, 0.03, z], box(-0.46, z, 0.13, 0.08), [
        ...lemon(1, -0.49, 0.84, 0.5),
        ...lemon(2, -0.41, 0.785, -0.35),
      ]);
    }
    /* やかん: 胴・ふた・つまみ・注ぎ口・取っ手 */
    {
      const X = -0.24,
        z = 0.96;
      /* 注ぎ口: 胴の下から立ち上がり、先だけ外へ曲がる */
      const spout = arc(44, (u) => [
        X + 0.076 + 0.05 * u + 0.05 * u ** 3.2,
        0.042 + 0.118 * u - 0.01 * u ** 4,
        z - 0.03 * (1 - u),
      ]);
      const grip = arc(40, (u) => {
        const a = Math.PI * u;
        return [X - (0.079 + 0.012 * Math.sin(a)) * Math.cos(a), 0.098 + 0.122 * Math.sin(a), z];
      });
      add(z, [X, 0.08, z], box(X, z, 0.19, 0.245, 0.12), [
        lathe(1, 0, X, z, [
          [0, 0.088],
          [0.004, 0.096],
          [0.012, 0.1],
          [0.035, 0.1035],
          [0.065, 0.098],
          [0.095, 0.082],
          [0.118, 0.06],
          [0.126, 0.05],
        ]),
        lathe(2, 0, X, z, [
          [0.124, 0.054],
          [0.13, 0.053],
          [0.14, 0.04],
          [0.148, 0.018],
          [0.15, 0.008],
        ]),
        lathe(3, 2, X, z, [
          [0.148, 0.007],
          [0.156, 0.009],
          [0.166, 0.015],
          [0.174, 0.015],
          [0.18, 0.008],
        ]),
        tube(4, 0, spout, (u) => 0.03 - 0.021 * u + 0.003 * u ** 8),
        tube(5, 0, grip.slice(0, 9), 0.0062),
        tube(6, 0, grip.slice(32), 0.0062),
        tube(7, 2, grip.slice(8, 33), 0.0088),
      ]);
    }
    /* 銅の鍋とふた、両側の真ちゅうの取っ手 */
    {
      const X = 0.13,
        z = 1.16,
        r = 0.112,
        h = 0.115;
      const ear = (s: number) =>
        arc(28, (u) => [X + s * (r - 0.002 + 0.036 * Math.sin(u * Math.PI)), 0.082, z - 0.035 + 0.07 * u]);
      add(z, [X, 0.07, z], box(X, z, 0.165, 0.18), [
        lathe(
          1,
          1,
          X,
          z,
          [
            [0, r - 0.006],
            [0.004, r - 0.001],
            [0.01, r],
            [h - 0.006, r],
            [h, r + 0.004],
          ],
          { smooth: false },
        ),
        lathe(2, 0, X, z, [
          [h - 0.001, r + 0.006],
          [h + 0.005, r + 0.006],
          [h + 0.008, r - 0.002],
          [h + 0.018, r * 0.72],
          [h + 0.026, r * 0.36],
          [h + 0.028, 0.012],
        ]),
        lathe(3, 6, X, z, [
          [h + 0.026, 0.008],
          [h + 0.036, 0.009],
          [h + 0.044, 0.017],
          [h + 0.052, 0.017],
          [h + 0.056, 0.008],
        ]),
        tube(4, 6, ear(-1), 0.0062),
        tube(5, 6, ear(1), 0.0062),
      ]);
    }
    /* 塩とこしょうの入れ物 */
    for (const [X, z] of [
      [0.335, 1.36],
      [0.415, 1.39],
    ])
      add(z, [X, 0.05, z], box(X, z, 0.035, 0.115), [
        lathe(1, 8, X, z, [
          [0, 0.024],
          [0.004, 0.026],
          [0.05, 0.022],
          [0.072, 0.02],
        ]),
        lathe(2, 0, X, z, [
          [0.072, 0.022],
          [0.08, 0.0225],
          [0.093, 0.018],
          [0.1, 0.008],
        ]),
      ]);
    /* 横棒と、つるした道具。泡立て器の細い針金・玉じゃくし・フライ返し */
    {
      const z = WZ - 0.05,
        y = RAIL_H,
        k = F / z,
        yr = HZ - (y - cam.eye) * k;
      let prims: Prim[] = [];
      /** 横の位置 X に掛けた物を 1 つの表にする。w は半分の幅、l は長さ */
      const hang = (X: number, w: number, l: number) => {
        add(z, [X, 0.4, z], [160 + (X - w) * k, yr - 3, 160 + (X + w) * k, yr + l * k], prims);
        prims = [];
      };
      const hook = (id: number, X: number) =>
        tube(
          id,
          0,
          arc(10, (u) => [
            X,
            y - 0.004 + 0.012 * Math.cos(u * 4.4 - 0.6) - 0.02 * u,
            z - 0.002 - 0.012 * Math.sin(u * 4.4 - 0.6),
          ]),
          0.0036,
        );
      /* 泡立て器 */
      {
        const X = -0.56;
        prims.push(
          hook(2, X),
          tube(
            3,
            8,
            [
              [X, y - 0.03, z - 0.01],
              [X, y - 0.15, z - 0.01],
            ],
            0.0085,
          ),
        );
        for (let k = 0; k < 5; k++) {
          const w = 0.042 * Math.cos((k / 5) * Math.PI + 0.2),
            d = 0.03 * Math.sin((k / 5) * Math.PI + 0.2);
          prims.push(
            tube(
              4 + (k % 2),
              0,
              arc(30, (u) => {
                const a = u * TAU * 0.5,
                  c = Math.sin(a) ** 0.8;
                const s = Math.cos(a);
                return [
                  X + w * s * (0.35 + 0.65 * c) * 1.15,
                  y - 0.15 - 0.155 * c,
                  z - 0.012 - d * s * (0.35 + 0.65 * c),
                ];
              }),
              0.0023,
            ),
          );
        }
      }
      hang(-0.56, 0.055, 0.34);
      /* 玉じゃくし */
      {
        const X = -0.375;
        prims.push(
          hook(2, X),
          tube(
            6,
            0,
            [
              [X, y - 0.03, z - 0.01],
              [X, y - 0.255, z - 0.014],
            ],
            (u) => 0.0062 - 0.002 * u,
          ),
          lathe(
            7,
            0,
            X,
            z - 0.05,
            [
              [y - 0.315, 0.004],
              [y - 0.31, 0.02],
              [y - 0.295, 0.035],
              [y - 0.275, 0.042],
              [y - 0.262, 0.044],
            ],
            { open: true },
          ),
        );
      }
      hang(-0.375, 0.055, 0.34);
      /* 小さな銅の鍋（柄を上に、底をこちらへ向けて） */
      {
        const X = 0.43;
        prims.push(
          hook(2, X),
          tube(
            8,
            6,
            [
              [X, y - 0.03, z - 0.01],
              [X, y - 0.16, z - 0.012],
            ],
            (u) => 0.008 - 0.0025 * u,
          ),
        );
        prims.push(pan(9, 7, X, y - 0.235, z - 0.02, 0.078));
      }
      hang(0.43, 0.09, 0.34);
      /* もう 1 つ小さいもの */
      {
        const X = 0.625;
        prims.push(
          hook(2, X),
          tube(
            10,
            6,
            [
              [X, y - 0.03, z - 0.01],
              [X, y - 0.14, z - 0.012],
            ],
            (u) => 0.007 - 0.002 * u,
          ),
        );
        prims.push(pan(11, 7, X, y - 0.2, z - 0.02, 0.06));
      }
      hang(0.625, 0.07, 0.29);
      prims = [
        tube(
          1,
          6,
          [
            [-1.6, y, z],
            [1.6, y, z],
          ],
          0.0115,
        ),
      ];
      add(z, [0, y, z], [-30, yr - 3, 350, yr + 3], prims);
    }
    return out;
  }
  /** 底をこちらへ向けて壁に掛けた鍋: 丸い板の縁が丸い */
  function pan(id: number, mat: number, X: number, Y: number, Z: number, r: number): Prim {
    return {
      id,
      mat,
      hit(dx, dy, eye) {
        const x = dx * Z - X,
          y = eye + dy * Z - Y,
          q = Math.hypot(x, y) / r;
        if (q > 1) return null;
        const e = clamp01((q - 0.8) / 0.2),
          /* 底はわずかにへこみ、同心円の磨き目がある */
          s = e > 0 ? Math.sin((e * Math.PI) / 2) * 0.98 : -0.1 * q + 0.012 * Math.sin(q * 60),
          c = Math.sqrt(Math.max(0, 1 - s * s));
        return { t: Z - 0.03 * c, n: norm(((x / r) * s) / (q || 1), ((y / r) * s) / (q || 1), -c) };
      },
    };
  }

  let list: Body[] = [],
    wall: Tex,
    counter: Tex,
    N: Float32Array;
  /** 奥の壁: 台所のタイル。左上から日が斜めに差し、窓の桟の影が落ちる */
  const wallTex = () => {
    const hung = list.filter((b) => b.z > WZ - 0.06);
    return bakeTex(
      -30,
      0,
      380,
      Math.ceil(WY) + 1,
      4,
      () => undefined,
      (x, y, c) => {
        const k = F / WZ,
          X = (x - 160) / k,
          h = cam.eye - (y - HZ) / k;
        /* 15 × 7.5 cm のタイルを半分ずつずらして貼る */
        const r = Math.floor(h / 0.075),
          u = X / 0.15 + (r & 1) * 0.5,
          i = Math.floor(u),
          fu = (u - i) * 0.15,
          fv = h - r * 0.075,
          e = Math.min(fu, 0.15 - fu, fv, 0.075 - fv),
          t = noiseAt(N, i * 37 + 11, r * 53 + 5) - 0.47;
        const line = sstep(0.0036, 0.0022, e),
          bev =
            sstep(0.011, 0.0036, e) *
            ((fv > 0.0375 ? 1 : -1) * (Math.min(fv, 0.075 - fv) < Math.min(fu, 0.15 - fu) ? 1 : 0.3)),
          base: RGB = [0.75 + 0.09 * t, 0.79 + 0.09 * t, 0.81 + 0.09 * t];
        /* 日の当たる斜めの四角 */
        const a = X + 0.55 * (h - 0.3),
          hs = h - 0.18 * X,
          pane = (p: number, q: number, w: number) => sstep(p - w, p + w, a) * sstep(q + w, q - w, a),
          v = sstep(0.09, 0.115, hs) * sstep(0.64, 0.61, hs) * (1 - 0.92 * sstep(0.022, 0.012, Math.abs(hs - 0.35))),
          sun = v * (pane(-0.36, -0.12, 0.01) + pane(-0.08, 0.16, 0.01)),
          amb = 0.78 + 0.2 * sstep(0.9, -0.9, X) + 0.1 * h,
          ao = 0.62 + 0.38 * sstep(0, 0.1, h);
        /* 掛けた道具と棒の影は、日と反対の右下へ落ちる */
        let hit = 0;
        for (const b of hung) {
          if (x < b.x0 + 3 || x > b.x1 + 5 || y < b.y0 + 4 || y > b.y1 + 7) continue;
          if (b.id(x - 3.6, y - 5)) hit++;
          if (b.id(x - 4.4, y - 5.6)) hit++;
          if (b.id(x - 4, y - 6.2)) hit++;
        }
        const sd = Math.min(1, hit / 3);
        for (let q = 0; q < 3; q++) {
          const g = mix(base, [0.56, 0.57, 0.58], line)[q] + bev * 0.06;
          c[q] = g * ao * (amb * (1 - 0.14 * sd) * [1, 0.985, 0.95][q] + (1 - 0.85 * sd) * sun * [0.36, 0.25, 0.08][q]);
        }
      },
    );
  };
  /** 台: 横に磨き目のあるステンレス。物の影と、縦にのびてぼけた映り込み。水切りの溝は描くたびに足す */
  const counterTex = () => {
    /* 台に置いた物と、その足もとの行 */
    const onTop = list.filter((b) => b.p[1] <= 0.2).map((b) => ({ b, yb: yOf(b.z) }));
    return bakeTex(
      -40,
      WY - 1,
      400,
      182 - WY,
      2,
      () => undefined,
      (x, y, c) => {
        const z = KZ / Math.max(1, y - HZ),
          X = ((x - 160) * z) / F,
          g = noiseLerp(N, X * 40, z * 900) - 0.47,
          g2 = noiseLerp(N, X * 15 + 77, 200 * Math.log(z)) - 0.47;
        let s = 0.42 + 0.2 * sstep(0.7, -0.9, X) + 0.1 * g + 0.06 * g2;
        const col: RGB = [s * 1.0, s * 1.0, s * 1.01];
        /* 物の映り込み: 物の足もとの行で折り返した所を、縦に長くぼかして読む */
        const m: RGB = [0, 0, 0];
        let w = 0;
        for (let k = 0; k < 7; k++) {
          const jx = (k % 3) - 1,
            up = y - 0 + (k - 3) * 1.6;
          for (const { b, yb } of onTop) {
            const ry = 2 * yb - up;
            if (up < yb - 2 || ry < b.y0 || x + jx < b.x0 || x + jx > b.x1) continue;
            const id = b.id(x + jx, ry);
            if (!id) continue;
            const q = b.color(id, x + jx, ry, 0, -1, 0, [0, 0, 0]),
              f = 1 / (1 + (up - yb) * 0.05);
            m[0] += q[0] * f;
            m[1] += q[1] * f;
            m[2] += q[2] * f;
            w += f;
            break;
          }
        }
        if (w) for (let q = 0; q < 3; q++) col[q] += (m[q] / w - col[q]) * (w / 7) * 0.62;
        /* 接した所と、窓の反対側へのびる影 */
        let d = 1;
        for (const [bx, , bz, r] of BLOBS) {
          const ex = X - bx,
            ez = z - bz,
            e = Math.hypot(ex, ez) / r;
          d *= 1 - 0.55 * sstep(1.22, 0.86, e);
          const al = ex * 0.95 + ez * 0.3,
            ac = -ex * 0.3 + ez * 0.95;
          if (al > 0) d *= 1 - 0.4 * sstep(r * 1.05, r * 0.6, Math.abs(ac)) * sstep(r * 3.4, r * 0.8, al);
        }
        /* 壁ぎわの陰 */
        d *= 0.6 + 0.4 * sstep(WZ, WZ - 0.12, z);
        s = d;
        c[0] = col[0] * s;
        c[1] = col[1] * s;
        c[2] = col[2] * s;
      },
    );
  };
  /** 灯りの支点の行。灯りから LAMP_L だけ上 */
  const LAMP_L = 1.3,
    PY = HZ - ((0.545 + LAMP_L - cam.eye) * F) / LAMP_Z;
  /** 物の画面でのずれ */
  const slide = (k: number, st: MetalSt) => sh(list[k].z, st);
  /** 画面の点を、灯りが真下に下がっているときの点へ直す */
  const lampAt = (sx: number, sy: number, st: MetalSt) => {
    return unswing(sx - sh(LAMP_Z, st), sy, 160, PY, st.sw);
  };
  const LC: RGB = [1, 0.95, 0.82];
  let ready = false;
  return {
    key: 'metal',
    init() {
      if (ready) return;
      ready = true;
      N = noise();
      list = bodies();
      wall = wallTex();
      counter = counterTex();
    },
    state(t, mv) {
      const u = mv ? t : 2,
        sw = swing(0.3 * Math.sin(u * 0.9), LAMP_L);
      return { cx: mv ? 0.07 * Math.sin(t * 0.3) : 0, l: [sw[0] * LAMP_L, 0.52 + (1 - sw[1]) * LAMP_L, LAMP_Z], sw };
    },
    top(sx, sy, st) {
      /* 灯り。電線はかさの上から画面の外へ */
      if (sy < list[0].y1 + 4) {
        const [x, y] = lampAt(sx, sy, st),
          id = list[0].id(x, y);
        if (id) return I.B0 + id;
        if (y < 14 && Math.abs(x - 160) < 0.45) return I.B0 + 2;
      }
      for (let k = 1; k < list.length; k++) {
        const b = list[k];
        if (sy < b.y0 || sy > b.y1) continue;
        const x = sx - slide(k, st);
        if (x < b.x0 || x > b.x1) continue;
        const id = b.id(x, sy);
        if (id) return I.B0 + k * 20 + id;
      }
      if (sy < WY) {
        return I.WALL;
      }
      const z = KZ / (sy - HZ),
        X = ((sx - 160) * z) / F + st.cx;
      return X > GX0 && X < GX1 && z > GZ0 && z < GZ1 ? I.GROOVE : I.COUNTER;
    },
    shade(id, sx, sy, st) {
      if (id >= I.B0) {
        const k = Math.floor((id - I.B0) / 20),
          q = (id - I.B0) % 20;
        if (k === 0 && q === 2) return [0.12, 0.12, 0.13];
        st.dir ??= list.map((b) => norm(st.l[0] - b.p[0], st.l[1] - b.p[1], st.l[2] - 0.12 - b.p[2]));
        const d = st.dir[k];
        if (k === 0) {
          const [x, y] = lampAt(sx, sy, st);
          return list[0].color(q, x, y, d[0], d[1], d[2], LC);
        }
        return list[k].color(q, sx - slide(k, st), sy, d[0], d[1], d[2], LC);
      }
      if (id === I.WALL) {
        const x = sx - sh(WZ, st),
          c = wall.at(x, sy),
          /* 灯りが壁に落とす明るみ */
          X = ((x - 160) * WZ) / F - st.l[0],
          h = cam.eye - ((sy - HZ) * WZ) / F - 0.3,
          /* かさより上は光が届きにくい */
          l = (0.62 / (1 + 11 * X * X + 7 * h * h)) * (1 - 0.7 * sstep(0.16, 0.34, h));
        return [c[0] * (0.8 + l * 0.8), c[1] * (0.8 + l * 0.72), c[2] * (0.8 + l * 0.54)];
      }
      const z = KZ / Math.max(1, sy - HZ),
        X = ((sx - 160) * z) / F + st.cx,
        c = counter.at(sx - sh(z, st), sy);
      /* 灯りと目の中間の向きに、磨き目か溝の面が向く所が光る */
      const ax = st.l[0] - X,
        ay = st.l[1],
        az = st.l[2] - z,
        la = 1 / Math.sqrt(ax * ax + ay * ay + az * az),
        bx = st.cx - X,
        lb = 1 / Math.sqrt(bx * bx + cam.eye * cam.eye + z * z),
        hy = ay * la + cam.eye * lb,
        hx = (ax * la + bx * lb) / hy,
        hz = (az * la - z * lb) / hy;
      const pool = 0.9 + 0.5 * la * la * 0.22;
      if (id === I.COUNTER) {
        const s = 0.42 / (1 + 60 * hx * hx) / (1 + 5 * hz * hz);
        return [c[0] * pool + s, c[1] * pool + s * 0.95, c[2] * pool + s * 0.82];
      }
      const q = (X - GX0) / GP,
        f = q - Math.floor(q),
        /* 溝の断面: 半分は平ら、半分は丸くへこむ */
        w = f < 0.5 ? 0 : (f - 0.75) * 7.2,
        e = hx + w,
        s = (f < 0.5 ? 0.42 / (1 + 60 * hx * hx) : 1.15 / (1 + 90 * e * e)) / (1 + 5 * hz * hz),
        /* 溝の左の面は暗く、右の面は窓を映して明るい */
        k = pool * (f < 0.5 ? 1 : w < 0 ? 0.5 + 0.16 * (w + 1.8) : 1.02 + 0.16 * w);
      return [c[0] * k + s, c[1] * k + s * 0.95, c[2] * k + s * 0.82];
    },
    prev(id, sx, sy, st, ps) {
      if (id >= I.B0) {
        const k = Math.floor((id - I.B0) / 20);
        if (k === 0) {
          const [x, y] = lampAt(sx, sy, st),
            [px, py] = unswing(x, y, 160, PY, ps.sw, -1);
          return [px + slide(0, ps), py];
        }
        return [sx - slide(k, st) + slide(k, ps), sy];
      }
      const z = id === I.WALL ? WZ : KZ / Math.max(1, sy - HZ);
      return [sx - sh(z, st) + sh(z, ps), sy];
    },
  };
}
