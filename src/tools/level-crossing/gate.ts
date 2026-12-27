/** 遮断機。原点は根元の地面で、軸は y、遮断かんは +x へ下りる。遮断かんとおもりは線路側（+y）に付く */
import { DIM } from './dims';
import { chain, type M4, R, T, TAU, type V3 } from './math';
import { GLOW, METAL, Mesh } from './mesh';
import { striped } from './striped';
import { gear, made, rim, teeth } from './works';

const Z = DIM.hingeZ,
  SIDE = 0.28,
  G = '#888888';
/** 根元の、遮断かんが曲がる継ぎ目の位置 */
export const JOINT = 0.62;

export function gateBox(): Mesh {
  const m = new Mesh();
  m.box(-0.36, 0.36, -0.3, 0.3, -0.1, 0.1, '#b0ada3');
  m.as(METAL, () => {
    m.box(-0.2, 0.2, -0.16, 0.16, 0.1, 0.28, '#8d9492');
    const c = ['#edb71c', '#1d1f21'],
      z = [0.28, 0.46, 0.64, 0.82, 1.0, 1.18];
    for (let i = 0; i < 5; i++) m.box(-0.29, 0.27, -0.2, 0.2, z[i], z[i + 1], c[i % 2]);
    m.box(-0.31, 0.29, -0.22, 0.22, 1.18, 1.215, '#c99a15');
  });
  m.box(-0.03, 0.03, -0.215, -0.2, 0.66, 0.78, '#8d9492');
  return m;
}
/** 遮断かんと一緒に回る腕とおもり。原点は軸 */
export function arm(): Mesh {
  const m = new Mesh();
  m.as(METAL, () => {
    m.rod([0, 0.2, 0], [0, SIDE + 0.05, 0], 0.055, '#6f787b', 14, 0.055, true);
    m.box(-0.62, 0.3, SIDE - 0.02, SIDE + 0.02, -0.045, 0.045, '#8a9396');
    m.box(0.25, JOINT, SIDE - 0.035, SIDE + 0.035, -0.055, 0.055, '#767f82');
  });
  return m;
}
export function weight(): Mesh {
  const m = new Mesh();
  m.as(METAL, () => {
    for (let i = 0; i < 3; i++)
      m.box(-0.66 + i * 0.085, -0.585 + i * 0.085, SIDE - 0.09, SIDE + 0.09, -0.15, 0.15, '#5c6568');
  });
  return m;
}
/** 遮断かん。原点は継ぎ目 */
export function pole(): Mesh {
  const m = new Mesh(),
    L = DIM.boom - JOINT;
  m.as(METAL, () => {
    m.rod([-0.06, SIDE, 0], [0.22, SIDE, 0], 0.062, '#6b7477', 12, 0.052, true);
    m.ball([0, SIDE, 0], 0.075, '#4c5457', 12, 8);
  });
  striped(m, [0.2, SIDE, 0], [L, SIDE, 0], 0.046, 0.026, 0.62);
  /* 赤い反射材 */
  for (const x of [1.75, 3.62, 5.48]) m.rod([x, SIDE, 0], [x + 0.2, SIDE, 0], 0.05, '#c62a1e', 10, 0.05, true);
  return m;
}
export const POLE_LAMPS = [3.0, 7.2];
export function poleLamps(): Mesh {
  const m = new Mesh();
  m.as(GLOW, () => {
    for (const x of POLE_LAMPS) m.ball([x, SIDE, 0.055], 0.042, '#8e1712', 10, 6);
  });
  return m;
}
/** 継ぎ目の先の向き。bend は曲がった角度で、道の外（-y）の斜め上へ動く */
export const bendAxis: V3 = [0, -Math.SQRT1_2, -Math.SQRT1_2];
export const swing = (th: number): M4 => chain(T(0, 0, Z), R([0, 1, 0], -th));
export const poleM = (th: number, bend: number): M4 =>
  chain(swing(th), T(JOINT, SIDE, 0), R(bendAxis, bend), T(0, -SIDE, 0));

/* ---------- 箱の中。歯車は y 軸まわりで、x-z の面で噛み合う。歯数と大きさは見積もり ---------- */
const N = { sector: 50, p2: 9, g2: 27, p1: 8, g1: 24, p0: 7 } as const;
const r = { sector: 0.19, p2: (0.19 * 9) / 50, g2: 0.0945, p1: 0.028, g1: 0.0754, p0: 0.022 } as const;
const S: readonly [number, number] = [0, Z];
const M: readonly [number, number] = [0, Z - r.sector - r.p2];
const F: readonly [number, number] = [0.1, M[1] - Math.sqrt((r.g2 + r.p1) ** 2 - 0.01)];
const E: readonly [number, number] = [0.1, F[1] - r.g1 - r.p0];
const frac = (x: number): number => x - Math.floor(x);
/** 歯が噛み合う、はじめの向き。a の中心から b の中心への向き al、歯 1 枚の角度 sa・sb */
const mesh = (al: number, pa: number, sa: number, sb: number): number =>
  al + Math.PI - sb * frac(0.5 - frac((al - pa) / sa));
const dir = (a: readonly [number, number], b: readonly [number, number]): number =>
  Math.atan2(b[1] - a[1], b[0] - a[0]);
const A0 = (-188 * Math.PI) / 180,
  SPAN = 15;
const s50 = TAU / N.sector;
const phi2 = mesh(dir(S, M), A0, s50, TAU / N.p2);
const phi1 = mesh(dir(M, F), 0, TAU / N.g2, TAU / N.p1);
const phi0 = mesh(dir(F, E), 0, TAU / N.g1, TAU / N.p0);
/** モータが遮断かんの何倍回るか */
export const RATIO = (N.sector / N.p2) * (N.g2 / N.p1) * (N.g1 / N.p0);

export type InnerKey = 'motor' | 'gear' | 'clutch' | 'sector' | 'brake' | 'frame';
export interface Inner {
  key: InnerKey;
  mesh: Mesh;
  at: (th: number) => M4;
}
/** 向き a は x から z へ測る。y 軸まわりの回転では符号が逆になる */
const put = (c: readonly [number, number], y: number, a: number): M4 => chain(T(c[0], y, c[1]), R([0, 1, 0], -a));
export function inner(): Inner[] {
  const disc = (rad: number, w: number, holes: number): Mesh =>
    made((m) => {
      m.rod([0, -w / 2, 0], [0, w / 2, 0], rad, G, 24, rad, true);
      for (let i = 0; i < holes; i++) {
        const a = (i / holes) * TAU;
        m.rod(
          [rad * 0.62 * Math.cos(a), -w / 2 - 0.004, rad * 0.62 * Math.sin(a)],
          [rad * 0.62 * Math.cos(a), w / 2 + 0.004, rad * 0.62 * Math.sin(a)],
          rad * 0.16,
          G,
          10,
          rad * 0.16,
          true,
        );
      }
    });
  /* 円のおよそ 1/4 の歯車。中心の軸から扇形に広がる */
  const sector = made((m) => {
    const t = teeth(r.sector, A0, A0 + SPAN * s50, SPAN, 0.016),
      w = 0.05,
      hub = 0.05,
      in0: [number, number][] = [
        [hub * Math.cos(A0 + SPAN * s50), hub * Math.sin(A0 + SPAN * s50)],
        [hub * Math.cos(A0 + (SPAN * s50) / 2), hub * Math.sin(A0 + (SPAN * s50) / 2)],
        [hub * Math.cos(A0), hub * Math.sin(A0)],
      ];
    rim(m, [...t, ...in0], -w / 2, w / 2);
    for (const y of [-w / 2, w / 2])
      for (let i = 0; i < t.length - 1; i++) m.tri([0, y, 0], [t[i][0], y, t[i][1]], [t[i + 1][0], y, t[i + 1][1]], G);
  });
  const solid = (rad: number, n: number, h: number, w: number): Mesh => {
    const g = gear(rad, n, h, w),
      t = teeth(rad, 0, TAU, n, h);
    g.as(METAL, () => {
      for (const y of [-w / 2, w / 2])
        for (let i = 0; i < t.length; i++) {
          const b = t[(i + 1) % t.length];
          g.tri([0, y, 0], [t[i][0], y, t[i][1]], [b[0], y, b[1]], G);
        }
    });
    return g;
  };
  const shaft = (rad: number, y0: number, y1: number): Mesh =>
    made((m) => m.rod([0, y0, 0], [0, y1, 0], rad, G, 14, rad, true));
  const spin2 = (th: number): number => (-th * N.sector) / N.p2,
    spin1 = (th: number): number => (-spin2(th) * N.g2) / N.p1,
    spin0 = (th: number): number => (-spin1(th) * N.g1) / N.p0;
  return [
    { key: 'sector', mesh: sector, at: (th) => put(S, -0.08, th) },
    { key: 'sector', mesh: shaft(0.03, -0.17, 0.3), at: (th) => put(S, 0, th) },
    { key: 'gear', mesh: solid(r.p2, N.p2, 0.015, 0.06), at: (th) => put(M, -0.08, phi2 + spin2(th)) },
    { key: 'gear', mesh: solid(r.g2, N.g2, 0.013, 0.03), at: (th) => put(M, 0.0, spin2(th)) },
    { key: 'gear', mesh: shaft(0.012, -0.15, 0.15), at: () => put(M, 0, 0) },
    { key: 'gear', mesh: solid(r.p1, N.p1, 0.013, 0.04), at: (th) => put(F, 0.0, phi1 + spin1(th)) },
    { key: 'gear', mesh: solid(r.g1, N.g1, 0.011, 0.028), at: (th) => put(F, 0.1, spin1(th)) },
    { key: 'clutch', mesh: disc(0.052, 0.05, 5), at: (th) => put(F, 0.052, spin1(th)) },
    { key: 'gear', mesh: solid(r.p0, N.p0, 0.011, 0.034), at: (th) => put(E, 0.1, phi0 + spin0(th)) },
    {
      key: 'motor',
      mesh: made((m) => {
        m.rod([0, -0.1, 0], [0, 0.06, 0], 0.058, G, 22, 0.058, true);
        m.rod([0, 0.06, 0], [0, 0.1, 0], 0.01, G, 10);
        m.box(-0.07, 0.07, -0.09, 0.05, -0.075, -0.055, G);
      }),
      at: () => put(E, 0, 0),
    },
    { key: 'brake', mesh: disc(0.045, 0.03, 4), at: (th) => put(E, -0.145, spin0(th)) },
    {
      key: 'frame',
      mesh: made((m) => {
        for (const y of [-0.12, 0.13]) {
          m.box(-0.12, 0.2, y - 0.004, y + 0.004, 0.33, 0.345, G);
          m.box(0.16, 0.18, y - 0.004, y + 0.004, 0.33, 0.95, G);
          m.box(-0.06, 0.18, y - 0.004, y + 0.004, 0.94, 0.955, G);
        }
      }),
      at: () => T(0, 0, 0),
    },
  ];
}
/** ラベルを付ける点（根元からの位置） */
export const INNER_AT: Record<string, V3> = {
  motor: [E[0] - 0.03, -0.1, E[1]],
  clutch: [F[0], 0.03, F[1]],
  gear: [M[0] - 0.05, -0.02, M[1] - 0.03],
  sector: [-0.12, -0.105, Z - 0.09],
  brake: [E[0] + 0.03, -0.16, E[1] - 0.02],
};
export const weightAt = (th: number): V3 => [-0.58 * Math.cos(th), SIDE, Z - 0.58 * Math.sin(th)];
export { SIDE };
