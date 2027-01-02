/** 2 つの電球の形 [mm]。y は口金の底から上。家庭用電球は外径 60・全長 110、豆電球は外径 11・全長 24 */
import { cross, sub, unit, type V3 } from '@lib/gfx/rods';
import { add } from './camera';
import type { Kind } from './lamp';
import { type Curve, Mesh, smoothed, through } from './mesh';

const TAU = Math.PI * 2;
/** 口金の手前を切り開く角度の半分 [rad] */
const CUT = 1.12;

export type Material = 'nickel' | 'copper' | 'brass' | 'moly' | 'vitrite' | 'solder';
export interface Shape {
  solids: { mat: Material; m: Mesh }[];
  glass: Mesh;
  stem: Mesh;
  /** フィラメント。離れて見るときほど、大きい巻きをまとめた太い管（r が半径）で描く */
  wire: { m: Mesh; r: number }[];
  /** 拡大する位置のまわりだけを細かくした線 */
  fine: Mesh;
  /** フィラメントの中心線 */
  axis: Curve;
  /** 「コイル」で見る点 */
  focus: V3;
  /** 全長 */
  h: number;
  leads: [V3[], V3[]];
  /** フィラメントを支える線。豆電球にはない */
  anchor: V3[];
  /** 名前を付ける部分の位置 */
  at: {
    globe: { y: number; r: number };
    /** ステムの中心の高さと半径、押せる範囲の上下 */
    stem: { y: number; r: number; range?: readonly [number, number] };
    shell: { r: number; y: number; range: readonly [number, number] };
    tip: number;
    /** focus から見た、コイルの内側 */
    inside: V3;
  };
}

/** コイルの線に沿う向きに直角な 2 つの向き */
function across(f: Curve, u: number, e: number): [V3, V3] {
  const t = unit(sub(f(u + e), f(u - e)));
  const b = unit(cross(t, [0, 1, 0.02]));
  return [cross(b, t), b];
}
/** 中心線 f のまわりに、半径 r で n 回巻いた線 */
const wound =
  (f: Curve, r: number, n: number, e: number): Curve =>
  (u) => {
    const [p, [a, b], t] = [f(u), across(f, u, e), TAU * n * u];
    return add(add(p, a, r * Math.cos(t)), b, r * Math.sin(t));
  };

/** ねじ山。pitch ごとに 1 周進み、[y0, y1] の両端で消える */
const thread =
  (pitch: number, depth: number, [y0, y1]: readonly [number, number], fade: number) =>
  (r: number, y: number, a: number): number =>
    r + depth * Math.sin(TAU * (y / pitch - a / TAU)) * Math.max(0, Math.min(1, (y - y0) / fade, (y1 - y) / fade));
/** はんだの盛り上がり */
const blob =
  (r: number): ((u: number) => number) =>
  (u) =>
    r * Math.sqrt(Math.max(0.05, 1 - (u * 2 - 1) ** 2));
/** ガラス球の上の丸い部分。a は頂点から測った角度の終わり */
const dome = (r: number, y: number, n: number, a: number): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = Math.PI / 2 - (i / n) * a;
    return [Math.max(0, r * Math.cos(t)), y + r * Math.sin(t)];
  });

function home(): Shape {
  const top = dome(30, 80, 34, 1.83);
  const neck = smoothed([top[30], top[34], [22.2, 47.5], [17.4, 39.5], [14.3, 32], [13.4, 25]]).slice(9);
  const glass = new Mesh().lathe([...top, ...neck], { n: 96 });

  /* 導入線を封じたガラス。上の部分は平たくつぶしてある */
  const stem = new Mesh().lathe(
    smoothed(
      [
        [13, 25.4],
        [11.6, 26],
        [8.4, 29],
        [6.2, 34],
        [5.2, 40],
        [4.6, 46],
        [3.4, 50.5],
        [1.5, 52.4],
        [1.25, 57],
        [1.25, 61],
        [1.9, 62.4],
        [1.6, 63.8],
        [0, 64.3],
      ],
      6,
    ),
    {
      n: 48,
      warp: (r, y, a) => r * (y > 38 && y < 53 ? 1 - 0.45 * Math.sin(((y - 38) / 15) * Math.PI) * Math.sin(a) ** 2 : 1),
    },
  );
  stem.lathe(
    [
      [2.1, 9.5],
      [2.1, 30],
      [2.4, 40],
    ],
    { n: 24 },
  );

  /* 口金（E26）。ねじ山の間隔は 3.629 mm */
  const brass = new Mesh()
    .lathe(
      Array.from({ length: 61 }, (_, i) => [12.45, 6.6 + (i / 60) * 15.4] as const),
      { n: 120, cut: CUT, warp: thread(3.629, 0.72, [6.4, 22.2], 1.4) },
    )
    .lathe(
      smoothed(
        [
          [12.45, 22],
          [13, 23.6],
          [13.7, 25],
          [13.9, 27],
        ],
        5,
      ),
      { n: 120, cut: CUT },
    )
    .lathe(
      smoothed(
        [
          [8.4, 5],
          [11.2, 5.7],
          [12.45, 6.6],
        ],
        4,
      ),
      { n: 120, cut: CUT },
    );
  const outer = smoothed(
    [
      [4.6, 1.4],
      [6.2, 2.6],
      [8.4, 4.9],
      [11.4, 6.2],
    ],
    5,
  );
  const inner = smoothed(
    [
      [2.6, 2.6],
      [4.6, 4.2],
      [7, 6.4],
      [11.2, 7.2],
    ],
    5,
  );
  const vitrite = new Mesh()
    .lathe(outer, { n: 90, cut: CUT })
    .lathe(inner, { n: 90, cut: CUT })
    .face(outer, inner, CUT);

  const left: V3[] = [
    [12.6, 23.2, 1.5],
    [11, 23.6, 2.6],
    [7.6, 22, 3.6],
    [4.6, 25, 2.6],
    [3.2, 34, 0.8],
    [2.9, 44, 0],
    [3.4, 52, 0],
    [6.6, 64, 0],
    [10, 77.6, 0],
  ];
  const right: V3[] = [
    [0, 2.2, 0],
    [-0.9, 6, 2.4],
    [-3.2, 14, 3.6],
    [-4.6, 24, 2.6],
    [-3.2, 34, 0.8],
    [-2.9, 44, 0],
    [-3.4, 52, 0],
    [-6.6, 64, 0],
    [-10, 77.6, 0],
  ];
  /* ステムから下は銅、上はニッケル。先を折り曲げてフィラメントを挟む */
  const copper = new Mesh();
  const nickel = new Mesh();
  for (const p of [left, right]) {
    copper.tube(through(p), 0.34, 60, 10, { u0: 0, u1: 0.56, cap: true });
    nickel.tube(through(p), 0.38, 60, 10, { u0: 0.555, u1: 1, cap: true });
  }
  for (const s of [1, -1])
    nickel.tube(
      through([
        [s * 9.6, 77.2, 0],
        [s * 10.1, 78.5, 0.1],
        [s * 10.6, 77.8, 0.2],
        [s * 10, 77, 0],
      ]),
      0.36,
      20,
      10,
      { cap: true },
    );
  const solder = new Mesh()
    .lathe(
      smoothed(
        [
          [0, 0],
          [2.6, 0.12],
          [4.3, 0.7],
          [4.7, 1.5],
          [2.8, 2.3],
          [0, 2.5],
        ],
        5,
      ),
      { n: 48 },
    )
    .tube(
      through([
        [12.2, 23, 1.1],
        [13, 23.4, 1.6],
        [13.6, 23.8, 1.7],
      ]),
      blob(0.95),
      12,
      12,
    );
  const anchor: V3[] = [
    [0, 63, 0],
    [0.2, 67, 1.6],
    [0.1, 73, 1.3],
    [0, 77.3, 0.62],
    [0, 78.5, 0.5],
    [0, 78.95, -0.1],
    [0, 78.3, -0.55],
    [0, 77.75, -0.1],
  ];
  const moly = new Mesh().tube(through(anchor), 0.13, 70, 8, { cap: true });

  /* 二重コイル。920 回巻いた線を、さらに 60 回巻く */
  const [n1, n2, r1, r2, rw] = [920, 60, 0.079, 0.225, 0.0255];
  const axis: Curve = (u) => {
    const x = -10 + 20 * u;
    return [x, 78.2 + 0.35 * (x / 10) ** 2, 0];
  };
  const once = wound(axis, r2, n2, 1e-3);
  const twice = wound(once, r1, n1, 1e-5);
  /* 拡大する位置 mid の前後 6 巻きだけを細かくする */
  const [mid, near] = [0.36, 6 / n2];
  const thin = new Mesh();
  for (const [u0, u1] of [
    [0, mid - near],
    [mid + near, 1],
  ])
    thin.tube(twice, rw, Math.round((u1 - u0) * n1 * 12), 6, { u0, u1, axis: once });
  const fine = new Mesh().tube(twice, rw, Math.round(near * 2 * n1 * 30), 14, {
    u0: mid - near,
    u1: mid + near,
    axis: once,
  });
  /* 見る点は、mid のすぐ近くで最も手前にある巻き */
  let focus = once(mid - 0.6 / n2);
  for (let u = mid - 0.6 / n2; u < mid + 0.6 / n2; u += 1e-5) {
    const p = once(u);
    if (p[2] > focus[2]) focus = p;
  }
  return {
    solids: [
      { mat: 'brass', m: brass },
      { mat: 'vitrite', m: vitrite },
      { mat: 'copper', m: copper },
      { mat: 'nickel', m: nickel },
      { mat: 'solder', m: solder },
      { mat: 'moly', m: moly },
    ],
    glass,
    stem,
    wire: [
      { m: new Mesh().tube(axis, r2 + r1 + rw, 120, 12, { cap: true }), r: 0.33 },
      { m: new Mesh().tube(once, r1 + rw, n2 * 26, 8, { axis }), r: 0.1 },
      { m: thin, r: rw },
    ],
    fine,
    axis,
    focus,
    h: 110,
    leads: [left, right],
    anchor,
    at: {
      globe: { y: 80, r: 30 },
      stem: { y: 44, r: 5.6, range: [28, 53] },
      shell: { r: 13, y: 14, range: [6.5, 23] },
      tip: 1.2,
      inside: [-0.02, -0.17, -0.12],
    },
  };
}

function mini(): Shape {
  const top = dome(5.6, 18.4, 30, 2);
  const neck = smoothed(
    [top[26], top[30], [3.86, 13.3], [3.7, 11.5], [3.7, 9], [3.2, 7.4], [1.2, 6.6], [0.5, 5.6], [0, 5.2]],
    6,
  ).slice(7);
  const glass = new Mesh().lathe([...top, ...neck], { n: 80 });
  /* 2 本の導入線を留めるガラスの玉 */
  const bead = new Mesh().tube(
    (u) => [-1.75 + 3.5 * u, 13.4, 0],
    (u) => 0.85 * Math.sqrt(Math.max(0.02, 1 - Math.abs(u * 2 - 1) ** 5)),
    24,
    20,
  );

  /* 口金（E10）。ねじ山の間隔は 1.814 mm */
  const brass = new Mesh()
    .lathe(
      Array.from({ length: 49 }, (_, i) => [4.4, 2.8 + (i / 48) * 6.6] as const),
      { n: 100, cut: CUT, warp: thread(1.814, 0.34, [2.7, 9.4], 0.8) },
    )
    .lathe(
      smoothed(
        [
          [4.4, 9.4],
          [4.7, 10],
          [4.5, 10.6],
          [4.05, 10.9],
        ],
        5,
      ),
      { n: 100, cut: CUT },
    )
    .lathe(
      smoothed(
        [
          [2.9, 2.1],
          [4, 2.3],
          [4.4, 2.8],
        ],
        4,
      ),
      { n: 100, cut: CUT },
    );
  const outer = smoothed(
    [
      [1.5, 0.9],
      [2.3, 1.4],
      [3.2, 2.2],
      [4, 2.6],
    ],
    5,
  );
  const inner = smoothed(
    [
      [0.9, 1.4],
      [1.7, 2.1],
      [2.7, 2.9],
      [3.9, 3.1],
    ],
    5,
  );
  const vitrite = new Mesh()
    .lathe(outer, { n: 80, cut: CUT })
    .lathe(inner, { n: 80, cut: CUT })
    .face(outer, inner, CUT);

  const left: V3[] = [
    [4.4, 10.7, 0.7],
    [4.05, 10.3, 0.8],
    [3.95, 8.4, 0.7],
    [2.6, 6.2, 0.6],
    [1.2, 7.2, 0.3],
    [1.2, 10, 0],
    [1.2, 13.4, 0],
    [1.35, 16, 0],
    [1.2, 18.2, 0],
  ];
  const right: V3[] = [
    [0, 1.2, 0],
    [-0.3, 3, 0.7],
    [-0.8, 5.2, 0.7],
    [-1.1, 6.6, 0.4],
    [-1.2, 7.6, 0.2],
    [-1.2, 10, 0],
    [-1.2, 13.4, 0],
    [-1.35, 16, 0],
    [-1.2, 18.2, 0],
  ];
  const copper = new Mesh();
  for (const p of [left, right]) copper.tube(through(p), 0.17, 90, 10, { cap: true });
  const solder = new Mesh()
    .lathe(
      smoothed(
        [
          [0, 0],
          [0.9, 0.08],
          [1.5, 0.4],
          [1.6, 0.95],
          [0.9, 1.4],
          [0, 1.5],
        ],
        5,
      ),
      { n: 40 },
    )
    .tube(
      through([
        [4.2, 10.5, 0.5],
        [4.55, 10.7, 0.75],
        [4.75, 10.9, 0.8],
      ]),
      blob(0.42),
      12,
      12,
    );

  /* 一重のコイル。34 回巻く */
  const [n1, r1, rw] = [34, 0.064, 0.018];
  const axis: Curve = (u) => {
    const x = -1.15 + 2.3 * u;
    return [x, 18.05 + 0.42 * (1 - (x / 1.15) ** 2), 0];
  };
  const [fx, fy] = axis(0.47);
  return {
    solids: [
      { mat: 'brass', m: brass },
      { mat: 'vitrite', m: vitrite },
      { mat: 'solder', m: solder },
      { mat: 'copper', m: copper },
    ],
    glass,
    stem: bead,
    wire: [
      { m: new Mesh().tube(axis, r1 + rw, 60, 12, { cap: true }), r: r1 + rw },
      { m: new Mesh().tube(wound(axis, r1, n1, 1e-3), rw, n1 * 40, 16, { axis, cap: true }), r: rw },
    ],
    fine: new Mesh(),
    axis,
    focus: [fx, fy, r1],
    h: 24,
    leads: [left, right],
    anchor: [],
    at: {
      globe: { y: 18.4, r: 5.6 },
      stem: { y: 13.4, r: 1.9 },
      shell: { r: 4.7, y: 6, range: [2.6, 9.5] },
      tip: 0.5,
      inside: [0.05, 0.03, -0.1],
    },
  };
}

const made: Partial<Record<Kind, Shape>> = {};
/** 電球の形。初めて使うときに作る */
export const shapeOf = (k: Kind): Shape => {
  made[k] ??= k === 'home' ? home() : mini();
  return made[k];
};
