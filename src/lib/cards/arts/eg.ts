import { clamp } from '../../num/clamp';
import { fx, mod, P, r1, TAU } from '../draw';

/* ---------- エレキギター: 上から見たソリッドボディ（特定の製品の形ではない） ---------- */
/** 点を通るなめらかな線（Catmull-Rom を 3 次ベジエに。両端は端点の向き） */
function spline(pts: [number, number][]): string {
  const n = pts.length,
    at = (i: number) => pts[Math.max(0, Math.min(n - 1, i))];
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1),
      p1 = at(i),
      p2 = at(i + 1),
      p3 = at(i + 2);
    d += `C${r1(p1[0] + (p2[0] - p0[0]) / 6)} ${r1(p1[1] + (p2[1] - p0[1]) / 6)} ${r1(p2[0] - (p3[0] - p1[0]) / 6)} ${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return d;
}

/** ネックが +x の向きのボディの輪郭（駒の近くが原点）。ネックの付け根の上から時計回りに下まで */
const EG_BODY: [number, number][] = [
  [29, -3],
  [26.2, -5.2],
  [27, -8.6],
  [31.5, -12.2],
  [36.5, -14.4],
  [39.2, -15.4],
  [39, -17.2],
  [36.4, -18],
  [32.6, -17.4],
  [28.5, -15.6],
  [23.5, -14],
  [17, -15.2],
  [9, -16.8],
  [1, -16],
  [-4.5, -11.5],
  [-6.8, -5],
  [-7, 1],
  [-5.8, 7.5],
  [-2, 13.8],
  [5, 16.9],
  [13, 16.4],
  [20, 14.2],
  [25.5, 14.6],
  [30.5, 15.6],
  [33.6, 14.4],
  [32.2, 11.4],
  [28.6, 8.6],
  [26.2, 5.2],
  [29, 3],
];

/** ピックガード */
const EG_GUARD: [number, number][] = [
  [26, -3.4],
  [24, -8],
  [17, -11.4],
  [9, -12],
  [3, -9],
  [1.5, -5],
  [1.5, 3],
  [6, 7],
  [13, 8.5],
  [17.5, 12],
  [23, 10.6],
  [25.5, 7],
  [26, 3.4],
];

export const loop = 3;

/* エレキギター: 大きく描いたボディ（ネックは左の端へ抜ける）。弦がコマ送りで揺れ、ケーブルから頭の平らな波が出る */
export function art(t: number): string {
  const s0 = 1.32,
    ox = 54,
    oy = 24,
    L = 48,
    X = (x: number): number => ox - s0 * x,
    Y = (y: number): number => oy + s0 * y,
    M = (q: [number, number]): [number, number] => [X(q[0]), Y(q[1])];
  let s = P('c', spline(EG_BODY.map(M))) + P('c t g', spline(EG_GUARD.map(M)));
  s += P(
    'c',
    `M${r1(X(30))} ${r1(Y(-3.2))}L${r1(X(L))} ${r1(Y(-2.6))}M${r1(X(L))} ${r1(Y(2.6))}L${r1(X(30))} ${r1(Y(3.2))}`,
  );
  let fr = '';
  for (let n = 1; n <= 21; n++) {
    const x = 2.5 + 63.5 * 2 ** (-n / 12);
    if (x > 30 && x < L - 0.5) fr += `M${r1(X(x))} ${r1(Y(-3))}V${r1(Y(3))}`;
  }
  s += P('c t g', fr);
  for (const px of [9, 23])
    s += `<rect class="b" x="${r1(X(px + 1.8))}" y="${r1(Y(-5))}" width="${r1(3.6 * s0)}" height="${r1(10 * s0)}" rx="${r1(0.6 * s0)}"/>`;
  s += `<rect class="c" x="${r1(X(3.5))}" y="${r1(Y(-4.6))}" width="${r1(2 * s0)}" height="${r1(9.2 * s0)}"/>`;
  for (const [kx, ky] of [
    [-1, 10.5],
    [5, 12],
  ])
    s += `<circle class="c t" cx="${r1(X(kx))}" cy="${r1(Y(ky))}" r="${r1(1.5 * s0)}"/>`;
  /* 弦: 3 弦だけコマ送りで揺らす */
  const sh = [0, 1, 0, -1][mod(Math.floor(t * 8 + 1e-9), 4)] * 0.66;
  for (let i = 0; i < 6; i++) {
    const y = (i - 2.5) * 0.85,
      a = `M${r1(X(2.5))} ${r1(Y(y))}`,
      b = `${r1(X(L))} ${r1(Y(y * 0.9))}`;
    s += P('c t', i === 2 && sh ? `${a}Q${r1(X((2.5 + L) / 2))} ${r1(Y(y) + sh * 2)} ${b}` : `${a}L${b}`);
  }
  /* ケーブルと、頭の平らな波（歪みの量をコマ送りで上下させる） */
  const [jx, jy] = M([7, 16.6]);
  s += P('c t', `M${r1(jx)} ${r1(jy)}C${r1(jx + 4)} ${r1(jy + 6)} 64 30 72 24`);
  const k = [2.2, 3, 4.5, 7, 4.5, 3][mod(Math.floor(t * 2 + 1e-9), 6)],
    ph = (TAU * mod(Math.floor(t * 8 + 1e-9), 12)) / 12,
    cl = (v: number) => clamp(v * k, -1, 1) / Math.min(1, k);
  s += P(
    'a',
    fx(
      (x) =>
        24 -
        14 * 0.95 * cl(Math.sin(((x - 72) / 45) * TAU * 2 + ph) + 0.3 * Math.sin(((x - 72) / 45) * TAU * 4 + 2 * ph)),
      72,
      117,
      160,
    ),
  );
  return s;
}
