import { type Bridge, DRIVE, HOLD, straight } from '../bridge';
import { add, aim, apply, chain, dist, ident, mix, norm, RA, rng, scl, T, type V3 } from '../math';
import { METAL, Mesh } from '../mesh';
import { barge, yacht } from '../ships';
import { house, lamp, tree } from '../town';
import { barrel, made, piston } from '../works';

/** スラウエルホフ橋。15 m 四方の路面を、道のわきの塔の軸から伸びる 2 本の腕が持ち上げる。軸は道に対して 45°。塔と腕の寸法は写真からの見積もり */
const Z = 4.8,
  E = 7.5,
  P: V3 = [-13.2, -13.2, Z + 4.4],
  D = norm([1, 1, 0]),
  U = norm([1, -1, 0]),
  A = 88 * (Math.PI / 180);
const BLUE = '#6d8fb4',
  YEL = '#d9b62f',
  CONC = '#b9b3a6';
export const slauer: Bridge = {
  span: 27,
  sky: { a: -58, e: 36, x: [-34, 30], y: [38, 8], z: 36, p: { a: -40, e: 42, x: [-27, 25] } },
  marks: [
    {
      t: 'おもり',
      c: 'h',
      at: (o) => apply(RA([-13.2, -13.2, 9.2], [1, -1, 0], o * A), [-18.1, -18.1, 14.4]),
      x: 0,
      y: -72,
    },
    { t: '油圧シリンダー', c: 'd', at: () => [-13, -16.6, 1.8], x: 104, y: 34 },
  ],
  say: { open: '橋が持ち上がる', close: '橋が下りる' },
  spec: {
    reach: 100,
    stop: 23,
    gate: 20.5,
    open: 13,
    close: 13,
    shipV: 4.4,
    shipFar: 100,
    hold: 28,
    ships: [{ len: 13 }, { len: 36 }],
    lanes: [
      { kind: 'car', dir: 1, off: -1.9, every: 4.6, v: 9 },
      { kind: 'car', dir: -1, off: -1.9, every: 5, v: 9 },
      { kind: 'bike', dir: 1, off: -5.6, every: 9, v: 4.2 },
      { kind: 'bike', dir: -1, off: -5.6, every: 8, v: 4.2 },
    ],
  },
  look: {
    water: [0.07, 0.115, 0.09],
    ripple: 0.34,
    sunDir: [0.42, -0.72, 0.55],
    ground: [0.22, 0.26, 0.16],
    horizon: [0.72, 0.8, 0.86],
  },
  shade: { at: [-2, 0, 8], r: 66 },
  views: {
    shore: { eye: [13, -64, 21], at: [-4, -1, 12], fov: 0.78 },
    ship: { eye: [2.5, -62, 6.5], at: [-4, 0, 14], fov: 0.92 },
    deck: { eye: [-50, 5.6, 9.2], at: [-3, -5, 13], fov: 0.9 },
  },
  mech: {
    eye: [18, -46, 13],
    at: [-8.5, -10.5, 11.5],
    fov: 0.66,
    tall: { eye: [43, -84, 26], at: [-7.6, -11, 9.6], fov: 0.5 },
  },
  path: straight(() => Z),
  cars: ['car', 'van', 'car', 'car'],
  ships: () => [yacht(13, '#e9ece9'), barge(36)],
  gates: [
    { at: [-20.5, 7.3, Z], dir: [0, -1, 0], len: 14 },
    { at: [20.5, -7.3, Z], dir: [0, 1, 0], len: 14 },
  ],
  lights: [
    { at: [-22, -7.4, Z], face: [-1, 0, 0] },
    { at: [22, 7.4, Z], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      d = new Mesh(),
      r = rng(2000),
      grass = '#83945f',
      grass2 = '#8c9c69',
      road = '#5d6164',
      bike = '#96493a';
    for (const s of [-1, 1]) {
      const q = (a: number, b: number, y0: number, y1: number, z0: number, z1: number, c: string, t = c) =>
        m.box(Math.min(s * a, s * b), Math.max(s * a, s * b), y0, y1, z0, z1, c, t);
      /* 橋台と道の土手 */
      q(E + 0.1, 24, -9, 9, -3, Z - 0.05, CONC, '#a9a89f');
      for (let i = 0; i < 5; i++)
        for (const y of [-9.02, 9.02]) q(9 + i * 3.1, 9.25 + i * 3.1, y - 0.02, y + 0.02, 0, Z - 0.6, '#8d887c');
      q(E + 0.1, 420, -3.9, 3.9, Z - 0.05, Z, road);
      q(E + 0.1, 420, 4.6, 6.9, Z - 0.05, Z, bike);
      q(E + 0.1, 420, -6.9, -4.6, Z - 0.05, Z, bike);
      q(24, 420, 3.9, 4.6, Z - 0.05, Z + 0.02, grass);
      q(24, 420, -4.6, -3.9, Z - 0.05, Z + 0.02, grass);
      for (let i = 0; i < 24; i++) q(12 + i * 5, 14.4 + i * 5, -0.07, 0.07, Z, Z + 0.012, '#eceae2');
      for (const y of [-3.7, 3.7]) q(9, 420, y - 0.05, y + 0.05, Z, Z + 0.012, '#eceae2');
      q(23.2, 23.7, s > 0 ? 0.2 : -3.7, s > 0 ? 3.7 : -0.2, Z, Z + 0.014, '#eceae2');
      const slope = (y0: number, y1: number, z0: number, z1: number) => {
        const A0: V3 = [s * 24, y0, z0],
          B0: V3 = [s * 420, y0, z0],
          C0: V3 = [s * 420, y1, z1],
          D0: V3 = [s * 24, y1, z1];
        s > 0 === y1 > y0 ? m.quad(A0, B0, C0, D0, grass) : m.quad(D0, C0, B0, A0, grass);
      };
      slope(6.9, 15, Z - 0.02, 1.4);
      slope(-6.9, -15, Z - 0.02, 1.4);
      for (const o of [-1, 1]) {
        const top: V3 = [s * 24, o * 6.9, Z - 0.02],
          rim = (i: number): V3 => {
            const a = ((i / 6) * Math.PI) / 2;
            return [s * (24 - Math.sin(a) * 4.6), o * (9 + Math.cos(a) * 6), 1.38];
          };
        for (let i = 0; i < 6; i++) {
          const a = rim(i),
            b = rim(i + 1);
          s * o > 0 ? m.tri(top, a, b, grass) : m.tri(top, b, a, grass);
        }
        m.quad(
          ...((s * o > 0
            ? [[s * 24, o * 6.9, Z - 0.02], rim(6), [s * 24, o * 8.98, 1.38], [s * 24, o * 8.98, Z - 0.02]]
            : [[s * 24, o * 8.98, Z - 0.02], [s * 24, o * 8.98, 1.38], rim(6), [s * 24, o * 6.9, Z - 0.02]]) as [
            V3,
            V3,
            V3,
            V3,
          ]),
          grass,
        );
      }
      for (const o of [-1, 1]) {
        const n = 20;
        for (let i = 0; i < n; i++) {
          const y0 = o * mix(9, 420, i / n),
            y1 = o * mix(9, 420, (i + 1) / n),
            k = (y: number) => 11 + Math.sin(y * 0.07 + s) * 1.2 + Math.max(0, 14 - Math.abs(y)) * 0.6;
          const a: V3 = [s * k(y0), y0, -0.6],
            b: V3 = [s * k(y1), y1, -0.6],
            c: V3 = [s * (k(y1) + 6), y1, 1.4],
            e: V3 = [s * (k(y0) + 6), y0, 1.4],
            f: V3 = [s * 420, y1, 1.6],
            g: V3 = [s * 420, y0, 1.6];
          if (s > 0 === o > 0) {
            m.quad(b, a, e, c, grass2);
            m.quad(c, e, g, f, i % 2 ? grass : '#899a64');
          } else {
            m.quad(a, b, c, e, grass2);
            m.quad(e, c, f, g, i % 2 ? grass : '#899a64');
          }
        }
      }
      /* 船を導く木の杭と水平の板 */
      for (const o of [-1, 1]) {
        for (let i = 0; i < 9; i++)
          m.rod(
            [s * (6.9 + i * 0.32), o * (8 + i * 2.6), -2],
            [s * (6.9 + i * 0.32), o * (8 + i * 2.6), 2.3],
            0.2,
            '#5a4a3a',
            7,
            0.2,
            true,
          );
        for (const z of [0.7, 1.7]) m.beam([s * 6.75, o * 8, z], [s * 9.3, o * 28.8, z], 0.16, 0.3, '#6b5846');
      }
      for (let i = 0; i < 6; i++) {
        lamp(m, s * (28 + i * 17), 7.8, Z - 0.3, 8.5, [0, -1, 0]);
      }
      for (const y of [-8.4, 8.4]) {
        for (const z of [0.55, 1.05])
          q(s < 0 && y < 0 ? 17.6 : E + 0.6, 24, y - 0.04, y + 0.04, Z + z - 0.04, Z + z + 0.04, BLUE);
        for (let i = 0; i < 9; i++)
          if (!(s < 0 && y < 0 && i < 5))
            q(8.2 + i * 1.95, 8.3 + i * 1.95, y - 0.04, y + 0.04, Z - 0.1, Z + 1.08, BLUE);
      }
      for (let i = 0; i < 60; i++) {
        const x = 34 + r() * 210,
          y = (r() < 0.5 ? -1 : 1) * (24 + r() * 200);
        tree(m, s * x, y, 1.4, 2.4 + r() * 2.6, i + s * 90 + 100, '#506b43', '#637c50');
      }
      for (let i = 0; i < 16; i++) tree(m, s * (44 + i * 13), 19, 1.4, 3.4, i + 400 + s * 40, '#546f46', '#678154');
    }
    house(m, 62, 58, 1.4, 34, 20, 2, '#a65a3f', '#6d7378', 'flat', 3.6);
    house(m, -74, 66, 1.4, 40, 24, 2, '#c9cdca', '#5f6a72', 'flat', 4);
    house(m, 86, -52, 1.4, 14, 10, 2, '#8f4c38', '#4e565c', 'gable');
    house(m, 104, -54, 1.4, 14, 10, 2, '#a4614a', '#4e565c', 'gable');
    house(m, 122, -52, 1.4, 14, 10, 2, '#8f4c38', '#4e565c', 'gable');
    house(m, -96, -58, 1.4, 14, 10, 2, '#9a563f', '#565e63', 'gable');
    house(m, -114, -60, 1.4, 14, 10, 2, '#b98468', '#565e63', 'gable');
    /* 遠くの教会と風車 */
    m.box(196, 206, 236, 246, 0, 30, '#9c5b45');
    m.rod([201, 241, 30], [201, 241, 52], 7, '#4b5a63', 8, 0.1);
    m.box(206, 236, 234, 248, 0, 13, '#9c5b45');
    m.gable(206, 236, 234, 248, 13, 9, '#5a646a', '#9c5b45');
    /* 塔。軸の両わきに 1 枚ずつ */
    m.shell(() => {
      for (const o of [-1, 1]) {
        const c = add(P, scl(U, o * 3.5)),
          th = 0.65;
        const g = (a: number, z: number, k: number): V3 => {
          const p = add(add(c, scl(D, a)), scl(U, k * th));
          return [p[0], p[1], z];
        };
        const pr: [number, number][] = [
          [-5.4, -1.5],
          [4.6, -1.5],
          [3.0, Z - 0.6],
          [1.3, P[2] + 0.9],
          [-1.4, P[2] + 0.9],
          [-3.6, Z + 0.6],
        ];
        for (const k of [-1, 1])
          for (let i = 1; i < 5; i++) {
            const a = g(...pr[0], k),
              b = g(...pr[i], k),
              e = g(...pr[i + 1], k);
            k < 0 ? m.tri(a, b, e, CONC) : m.tri(a, e, b, CONC);
            m.tri(k < 0 ? a : e, b, k < 0 ? e : a, CONC);
          }
        for (let i = 0; i < 6; i++) {
          const a = pr[i],
            b = pr[(i + 1) % 6];
          m.quad(g(a[0], a[1], 1), g(b[0], b[1], 1), g(b[0], b[1], -1), g(a[0], a[1], -1), '#c6c0b3');
          m.quad(g(a[0], a[1], -1), g(b[0], b[1], -1), g(b[0], b[1], 1), g(a[0], a[1], 1), '#c6c0b3');
        }
        m.as(METAL, () => m.rod(add(c, scl(U, o * 0.6)), add(c, scl(U, o * 1.0)), 0.75, '#5f7f9f', 16, 0.75, true));
      }
    });
    /* 腕・路面・後ろの丸い重り（まとめて回る） */
    d.as(METAL, () => {
      const at = (a: number, z: number, u: number): V3 => {
        const p = add(P, add(scl(D, a), scl(U, u)));
        return [p[0], p[1], P[2] + z];
      };
      const prof: [number, number, number][] = [
        [-6.4, 3.7, 1.7],
        [-3.6, 2.7, 1.9],
        [0, 0.4, 2.0],
        [3.2, -2.7, 1.5],
        [5.4, -4.75, 1.0],
        [8.4, -5.0, 0.8],
      ];
      for (const o of [-1, 1]) {
        for (let i = 0; i < prof.length - 1; i++) {
          const a = prof[i],
            b = prof[i + 1],
            ua = o * 2.35,
            w = 0.95;
          const c = (p: [number, number, number], up: number, sd: number): V3 =>
            at(p[0], p[1] + (up * p[2]) / 2, ua + (sd * w) / 2);
          const q = (x: V3, y: V3, z: V3, v: V3, k: string) => {
            d.quad(x, y, z, v, k);
          };
          q(c(a, 1, 1), c(b, 1, 1), c(b, 1, -1), c(a, 1, -1), '#86a5c4');
          q(c(a, -1, -1), c(b, -1, -1), c(b, -1, 1), c(a, -1, 1), '#5b7a9c');
          q(c(a, -1, 1), c(b, -1, 1), c(b, 1, 1), c(a, 1, 1), BLUE);
          q(c(a, 1, -1), c(b, 1, -1), c(b, -1, -1), c(a, -1, -1), BLUE);
        }
        d.beam(at(8.2, -4.95, o * 2.35), at(26.5, -4.95, o * 2.35), 0.7, 0.75, '#5c6f7c');
      }
      for (const a of [-2.6, 1.9, 4.0]) {
        const z = a < 0 ? 2.1 : a < 3 ? -1.45 : -3.4;
        d.rod(at(a, z, -2.35), at(a, z, 2.35), 0.32, YEL, 10);
      }
      d.rod(at(-6.9, 3.9, -4), at(-6.9, 3.9, 4), 1.75, BLUE, 26, 1.75, true);
      for (const o of [-1, 1]) {
        d.rod(at(-6.9, 3.9, o * 4.0), at(-6.9, 3.9, o * 4.25), 1.95, YEL, 26, 1.95, true);
        d.rod(at(-6.9, 3.9, o * 4.2), at(-6.9, 3.9, o * 4.4), 1.35, '#7d9cbd', 22, 1.35, true);
      }
      d.rod([P[0] + U[0] * -4, P[1] + U[1] * -4, P[2]], [P[0] + U[0] * 4, P[1] + U[1] * 4, P[2]], 0.4, '#6b7a86', 12);
      d.box(-E, E, -E, E, Z - 0.65, Z - 0.05, YEL, '#8d8f8c');
      d.box(-E, E, -3.9, 3.9, Z - 0.05, Z, road);
      d.box(-E, E, 4.6, 6.9, Z - 0.05, Z, bike);
      d.box(-E, E, -6.9, -4.6, Z - 0.05, Z, bike);
      for (let i = 0; i < 6; i++) {
        const x = -E + 0.6 + i * 2.75;
        d.box(x, x + 0.22, -E + 0.1, E - 0.1, Z - 0.95, Z - 0.65, '#5f4f45');
      }
      for (let i = 0; i < 3; i++) d.box(-6.5 + i * 5, -4.1 + i * 5, -0.07, 0.07, Z, Z + 0.012, '#eceae2');
      for (const y of [-E + 0.12, E - 0.12]) {
        for (const z of [0.55, 1.05]) d.box(-E, E, y - 0.04, y + 0.04, Z + z - 0.04, Z + z + 0.04, BLUE);
        for (let i = 0; i < 9; i++)
          d.box(-E + 0.05 + i * 1.85, -E + 0.13 + i * 1.85, y - 0.04, y + 0.04, Z, Z + 1.08, BLUE);
      }
    });
    return {
      still: m,
      parts: { deck: d },
      pose: (o) => ({ deck: [RA(P, U, o * A)] }),
      /* 油圧シリンダー 2 本・内径 360 mm・長さ 4.1 m は Hydropack の記述、柱の後ろで腕を下へ引く付き方は写真で確かめた。取り付けの高さは見積もり */
      works: () => {
        const at = (a: number, z: number, u: number): V3 => {
            const p = add(P, add(scl(D, a), scl(U, u)));
            return [p[0], p[1], P[2] + z];
          },
          us = [-2.35, 2.35],
          L = 4.1,
          ROD = 3.9,
          base = us.map((u) => at(-1.9, P[2] - 1.6 > 0 ? 1.7 - P[2] : 0, u)),
          tip = us.map((u) => at(-2.5, 0.7, u));
        const weight = made((w) => {
            w.rod(at(-6.9, 3.9, -4.3), at(-6.9, 3.9, 4.3), 1.85, '#888888', 26, 1.85, true);
          }),
          shaft = made((w) => w.rod(at(0, 0, -4.7), at(0, 0, 4.7), 0.42, '#888888', 16, 0.42, true));
        const spin = (o: number) => RA(P, U, o * A),
          ends = (o: number) => tip.map((p) => apply(spin(o), p));
        return {
          parts: {
            weight: { mesh: weight, tone: HOLD },
            shaft: { mesh: shaft, tone: HOLD },
            barrel: { mesh: barrel(0.26, L), tone: DRIVE },
            rod: { mesh: piston(0.13, ROD), tone: DRIVE },
          },
          pose: (o) => {
            const e = ends(o),
              m = base.map((b, i) => aim(b, e[i], U));
            return {
              weight: [spin(o)],
              shaft: [ident()],
              barrel: m,
              rod: m.map((k, i) => chain(k, T(0, 0, dist(base[i], e[i])))),
            };
          },
        };
      },
    };
  },
};
