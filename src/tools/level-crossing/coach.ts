/** 列車の形。先頭・中間・最後尾の車両と、運転台 */
import { TRAIN } from './dims';
import { RZ, T, type V3 } from './math';
import { type Col, GLASS, GLOW, METAL, Mesh } from './mesh';

/* ---------- 列車 ---------- */
type P2 = readonly [number, number];
/** 断面の折れ線（y, z）を x0 から x1 へ押し出す。色は辺ごと */
function hull(m: Mesh, a: readonly P2[], x0: number, b: readonly P2[], x1: number, col: (i: number) => Col): void {
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    m.quad([x0, a[i][0], a[i][1]], [x0, a[j][0], a[j][1]], [x1, b[j][0], b[j][1]], [x1, b[i][0], b[i][1]], col(i));
  }
}
const W = TRAIN.w / 2;
/** 右下から左回り */
const SEC: readonly P2[] = [
  [W - 0.05, 0.93],
  [W, 1.12],
  [W, 1.62],
  [W, 2.0],
  [W - 0.02, 2.9],
  [W - 0.06, 3.2],
  [W - 0.32, 3.5],
  [W - 0.85, 3.64],
  [-W + 0.85, 3.64],
  [-W + 0.32, 3.5],
  [-W + 0.06, 3.2],
  [-W + 0.02, 2.9],
  [-W, 2.0],
  [-W, 1.62],
  [-W, 1.12],
  [-W + 0.05, 0.93],
];
const CREAM = '#ece6d4',
  BAND = '#2f6b73',
  ROOF = '#9aa09f';
const paint = (i: number): Col =>
  i === 15 ? '#555b5d' : i <= 1 || i === 14 || i === 13 ? BAND : i >= 5 && i <= 9 ? ROOF : CREAM;
/** 台車の中心の、車両の中心からの距離・車軸の間隔 */
export const BOGIE = 6.9,
  AXLE = 2.1,
  WHEEL = 0.43;
/** 1 両。原点は車両の中心の、レールの上面。lead は +x の端を運転台にする */
export function coach(lead: boolean, tail: boolean, panto: boolean): Mesh {
  const m = new Mesh(),
    L = TRAIN.car / 2 - 0.22,
    nose = 0.55;
  const x0 = tail ? -L + nose : -L,
    x1 = lead ? L - nose : L;
  m.as(METAL, () => {
    hull(m, SEC, x1, SEC, x0, paint);
    const end = (x: number, s: number): void => {
      for (let i = 1; i < SEC.length - 1; i++) {
        const [a, b, c] = [SEC[0], SEC[i], SEC[i + 1]],
          p = (q: P2): V3 => [x, q[0], q[1]];
        if (s > 0) m.tri(p(a), p(b), p(c), CREAM);
        else m.tri(p(a), p(c), p(b), CREAM);
      }
    };
    if (!lead) end(x1, 1);
    if (!tail) end(x0, -1);
    for (const s of [...(lead ? [1] : []), ...(tail ? [-1] : [])])
      m.in(s > 0 ? T(0, 0, 0) : RZ(Math.PI), () => {
        const F: readonly P2[] = SEC.map(([y, z]) => [y * (z > 2.9 ? 0.93 : 0.95), z > 3 ? z - 0.12 : z] as P2),
          xa = L - nose,
          k = (z: number): number => L - Math.max(0, z - 1.9) * 0.26;
        for (let i = 0; i < SEC.length; i++) {
          const j = (i + 1) % SEC.length;
          m.quad(
            [xa, SEC[i][0], SEC[i][1]],
            [k(F[i][1]), F[i][0], F[i][1]],
            [k(F[j][1]), F[j][0], F[j][1]],
            [xa, SEC[j][0], SEC[j][1]],
            paint(i),
          );
        }
        /* 正面。下から下の色の線・窓・屋根の縁 */
        const row = (z0: number, z1: number, w0: number, w1: number, c: Col, d = 0): void =>
          m.quad([k(z0) + d, -w0, z0], [k(z0) + d, w0, z0], [k(z1) + d, w1, z1], [k(z1) + d, -w1, z1], c);
        row(0.93, 1.62, 1.29, 1.33, BAND);
        row(1.62, 2.0, 1.33, 1.33, CREAM);
        row(2.0, 2.9, 1.33, 1.3, CREAM);
        row(2.9, 3.08, 1.3, 1.25, CREAM);
        m.tri([k(3.08), -1.25, 3.08], [k(3.08), 1.25, 3.08], [k(3.52), 0.5, 3.52], CREAM);
        m.tri([k(3.08), -1.25, 3.08], [k(3.52), 0.5, 3.52], [k(3.52), -0.5, 3.52], CREAM);
        m.as(GLASS, () => row(1.98, 2.96, 1.24, 1.2, '#1d262b', 0.02));
        for (const y of [-0.42, 0.42]) m.beam([k(1.98) + 0.03, y, 1.98], [k(2.96) + 0.03, y, 2.96], 0.05, 0.03, CREAM);
        m.box(L - 0.1, L + 0.06, -1.2, 1.2, 0.35, 0.93, '#3d4346');
        m.box(L - 0.1, L + 0.35, -0.14, 0.14, 0.7, 0.98, '#2b2f31');
        for (const y of [-1, 1]) {
          m.box(L - 0.02, L + 0.025, y * 0.98 - 0.24, y * 0.98 + 0.24, 1.26, 1.5, '#2a2f31');
          m.as(GLOW, () => {
            m.box(L + 0.02, L + 0.04, y * 0.88 - 0.1, y * 0.88 + 0.1, 1.29, 1.47, s > 0 ? '#fff2cc' : '#c9c2a8');
            m.box(L + 0.02, L + 0.04, y * 1.11 - 0.07, y * 1.11 + 0.07, 1.31, 1.45, s > 0 ? '#35120f' : '#d3231a');
          });
        }
        m.as(GLOW, () => m.box(k(2.99) + 0.01, k(2.99) + 0.03, -0.45, 0.45, 2.98, 3.13, '#c98a2a'));
      });
  });
  /* 側面の扉と窓 */
  const doors = [-6.6, 0, 6.6];
  for (const s of [-1, 1]) {
    const y = s * (W + 0.008),
      pane = (a: number, b: number, z0: number, z1: number, c: Col, d = 0): void => {
        const q = y + s * d;
        if (s < 0) m.quad([a, q, z0], [b, q, z0], [b, q, z1], [a, q, z1], c);
        else m.quad([b, q, z0], [a, q, z0], [a, q, z1], [b, q, z1], c);
      };
    for (const x of doors) {
      m.as(METAL, () => {
        pane(x - 0.72, x + 0.72, 1.08, 2.96, '#8e9697');
        pane(x - 0.68, x - 0.012, 1.1, 2.93, '#d9d6c9', 0.004);
        pane(x + 0.012, x + 0.68, 1.1, 2.93, '#d9d6c9', 0.004);
      });
      m.as(GLASS, () => {
        pane(x - 0.55, x - 0.12, 1.95, 2.75, '#273138', 0.008);
        pane(x + 0.12, x + 0.55, 1.95, 2.75, '#273138', 0.008);
      });
    }
    m.as(GLASS, () => {
      for (const [a, b] of [
        [-5.55, -3.42],
        [-3.3, -1.1],
        [1.1, 3.3],
        [3.42, 5.55],
      ])
        pane(a, b, 1.92, 2.78, '#273138', 0.002);
      pane(-8.95, -7.7, 1.92, 2.78, '#273138', 0.002);
      pane(7.7, 8.95, 1.92, 2.78, '#273138', 0.002);
    });
  }
  /* 屋根と床下 */
  m.box(-2.1, 2.1, -0.85, 0.85, 3.6, 3.92, '#b4b9b8', '#c6cac8');
  for (const x of [-6.5, 6.5]) m.box(x - 0.9, x + 0.9, -0.55, 0.55, 3.6, 3.76, '#a5abaa');
  for (const [a, b, w] of [
    [-4.4, -2.7, 1.12],
    [-2.3, -0.3, 1.18],
    [0.1, 1.5, 1.05],
    [1.9, 4.3, 1.15],
  ])
    m.box(a, b, -w, w, 0.36, 0.93, '#4a5052');
  for (const x of [-BOGIE, BOGIE]) {
    m.box(x - 1.45, x + 1.45, -1.02, -0.86, 0.4, 0.62, '#3b4043');
    m.box(x - 1.45, x + 1.45, 0.86, 1.02, 0.4, 0.62, '#3b4043');
    m.box(x - 0.35, x + 0.35, -0.95, 0.95, 0.5, 0.86, '#383d40');
    for (const w of [-AXLE / 2, AXLE / 2])
      for (const s of [-1, 1]) {
        m.rod([x + w, s * 0.5, WHEEL], [x + w, s * 0.62, WHEEL], WHEEL, '#565d60', 18, WHEEL, true);
        m.rod([x + w, s * 0.84, WHEEL], [x + w, s * 1.05, WHEEL], 0.13, '#2d3133', 8, 0.13, true);
      }
  }
  if (panto) {
    const c = '#5d6567';
    for (const y of [-0.5, 0.5]) m.rod([5.6, y, 3.8], [7.4, y, 3.8], 0.035, c, 6);
    m.rod([7.2, 0, 3.85], [5.9, 0, 4.45], 0.04, c, 6);
    m.rod([5.9, 0, 4.45], [6.9, 0, 5.0], 0.03, c, 6);
    m.beam([6.9, -0.85, 5.02], [6.9, 0.85, 5.02], 0.1, 0.04, '#3a3f41');
  }
  if (!lead) m.box(L, L + 0.44, -0.75, 0.75, 0.95, 3.2, '#3a3f42');
  return m;
}
/** 運転台から見るときの、手前の窓と机。原点は先頭の正面 */
export function cab(): Mesh {
  const m = new Mesh(),
    D = '#23282b';
  m.block(1.2, [-0.62, -0.1, -1.5, 1.5], 2.1, [-0.5, -0.12, -1.5, 1.5], D, '#3b4246');
  m.box(-0.45, -0.2, 0.05, 0.85, 2.1, 2.16, '#171b1d', '#2c3336');
  for (const y of [0.25, 0.6]) m.rod([-0.33, y, 2.16], [-0.33, y, 2.165], 0.085, '#56656b', 18, 0.085, true);
  for (const y of [-0.42, 1.32, -1.32]) m.beam([-0.12, y, 1.9], [-0.34, y, 3.1], 0.07, 0.05, D);
  m.box(-0.45, -0.3, -1.5, 1.5, 2.98, 3.4, D);
  return m;
}
