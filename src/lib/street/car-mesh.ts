/** 近くで見る乗用車 1 台の形。ABS とカーブと緩和曲線が使う。重心の下の路面が原点で、前が x・右が y。車輪は別の形にして、回して置く */
import { Geo, hex, type RGB, TAU, tone, type V3 } from './car-geo';

const DARK = hex('#1a1f22');
const GLASS = hex('#2b3942');
/** 上の輪郭 [x, z]。2 つ目の並びは窓のある所 */
const TOP: readonly (readonly [number, number])[] = [
  [2.05, 0.3],
  [2.12, 0.52],
  [2.0, 0.7],
  [1.55, 0.8],
  [1.02, 0.89],
  [0.28, 1.33],
  [-0.1, 1.41],
  [-0.75, 1.4],
  [-1.25, 1.24],
  [-1.78, 0.98],
  [-2.12, 0.92],
  [-2.2, 0.62],
  [-2.14, 0.3],
];
const half = (z: number): number => (z <= 0.88 ? 0.84 + 0.02 * Math.min(1, z / 0.6) : 0.86 - (z - 0.88) * 0.42);
export function carBody(paint: RGB): Geo {
  const g = new Geo();
  g.gloss = 0.55;
  for (let i = 0; i + 1 < TOP.length; i++) {
    const [x0, z0] = TOP[i],
      [x1, z1] = TOP[i + 1],
      a = half(z0),
      b = half(z1),
      glass = i === 4 || i === 8;
    g.quad([x0, -a, z0], [x0, a, z0], [x1, b, z1], [x1, -b, z1], paint);
    if (glass) {
      const k = 0.02,
        at = (t: number, s: number): V3 => [
          x0 + (x1 - x0) * t + (i === 4 ? k : -k),
          s * (a + (b - a) * t - 0.1),
          z0 + (z1 - z0) * t + k,
        ];
      g.quad(at(0.06, -1), at(0.06, 1), at(0.95, 1), at(0.95, -1), GLASS);
    }
    for (const s of [-1, 1]) {
      const lo = 0.26;
      /* 側面は、腰の線（z = 0.88）で上下に分ける */
      const m0 = Math.min(z0, 0.88),
        m1 = Math.min(z1, 0.88);
      g.quad([x0, s * 0.84, lo], [x1, s * 0.84, lo], [x1, s * half(m1), m1], [x0, s * half(m0), m0], paint, [
        0,
        s * 0.98,
        0.2,
      ]);
      if (z0 > 0.88 || z1 > 0.88)
        g.quad([x0, s * half(m0), m0], [x1, s * half(m1), m1], [x1, s * b, z1], [x0, s * a, z0], paint, [
          0,
          s * 0.92,
          0.38,
        ]);
    }
  }
  /* 横の窓 */
  for (const s of [-1, 1])
    for (const w of [
      [
        [0.84, 0.93],
        [0.3, 1.27],
        [-0.12, 1.34],
        [-0.12, 0.93],
      ],
      [
        [-0.2, 0.93],
        [-0.2, 1.34],
        [-0.76, 1.33],
        [-1.18, 1.18],
        [-1.32, 0.96],
      ],
    ])
      for (let i = 1; i + 1 < w.length; i++) {
        const p = (q: number[]): V3 => [q[0], s * (half(q[1]) + 0.012), q[1]];
        g.tri(p(w[0]), p(w[i]), p(w[i + 1]), GLASS, [0, s * 0.92, 0.38]);
      }
  g.gloss = 0.05;
  /* 車輪の入る所 */
  for (const x of [1.3, -1.3])
    for (const s of [-1, 1])
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI,
          b = ((i + 1) / 14) * Math.PI,
          y = s * 0.868;
        g.tri(
          [x, y, 0.3],
          [x + 0.39 * Math.cos(a), y, 0.3 + 0.39 * Math.sin(a)],
          [x + 0.39 * Math.cos(b), y, 0.3 + 0.39 * Math.sin(b)],
          DARK,
          [0, s, 0],
        );
      }
  g.box(-2.05, 1.98, -0.8, 0.8, 0.17, 0.3, DARK);
  /* ランプとナンバー */
  g.gloss = 0.7;
  for (const s of [-1, 1]) {
    g.quad([2.1, s * 0.5, 0.56], [2.1, s * 0.82, 0.56], [2.0, s * 0.82, 0.71], [2.04, s * 0.5, 0.69], hex('#f7f4e2'));
    g.box(1.0, 1.14, s * 0.86, s * 1.0, 0.92, 1.04, tone(paint, 0.92));
  }
  g.box(-2.225, -2.2, -0.22, 0.22, 0.5, 0.62, hex('#e9ebe6'));
  return g;
}
export function carBrake(): Geo {
  const g = new Geo();
  for (const s of [-1, 1]) g.box(-2.225, -2.12, s * 0.44, s * 0.83, 0.7, 0.84, hex('#ff2b1c'));
  return g;
}
/** 車輪。中心が原点で、y 軸のまわりに回る。s は外の向き */
export function carWheel(s: number): Geo {
  const g = new Geo(),
    R = 0.31;
  g.gloss = 0.12;
  g.lathe(
    [
      [0.2, -0.1],
      [0.28, -0.1],
      [R, -0.07],
      [R, 0.07],
      [0.28, 0.1],
      [0.2, 0.1],
    ],
    hex('#20262a'),
    30,
  );
  g.gloss = 0.6;
  const rim = hex('#c3cacf'),
    y = s * 0.082;
  g.lathe(
    [
      [0.215, y - s * 0.02],
      [0.215, y],
      [0.188, y],
      [0.185, y - s * 0.06],
    ],
    rim,
    30,
  );
  g.gloss = 0.1;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU,
      b = ((i + 1) / 24) * TAU,
      q = y - s * 0.055;
    g.tri(
      [0, q, 0],
      [0.19 * Math.cos(a), q, 0.19 * Math.sin(a)],
      [0.19 * Math.cos(b), q, 0.19 * Math.sin(b)],
      hex('#3b444a'),
      [0, s, 0],
    );
  }
  g.gloss = 0.5;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU,
      c = Math.cos(a),
      n = Math.sin(a),
      p = (r: number, w: number): V3 => [r * c - w * n, y, r * n + w * c];
    g.quad(p(0.02, -0.03), p(0.195, -0.026), p(0.195, 0.026), p(0.02, 0.03), i ? rim : hex('#f0b92a'), [0, s, 0]);
  }
  return g;
}
export const WHEELS: readonly (readonly [number, number])[] = [
  [1.3, -0.77],
  [1.3, 0.77],
  [-1.3, -0.77],
  [-1.3, 0.77],
];
export const WHEEL_R = 0.31;
