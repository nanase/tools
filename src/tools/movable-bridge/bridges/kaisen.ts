import { type Bridge, DRIVE, HOLD } from '../bridge';
import { ident, mix, RZ, rng, TAU, type V3 } from '../math';
import { METAL, Mesh } from '../mesh';
import { tour } from '../ships';
import { house, pine } from '../town';
import { arc, made } from '../works';

/** 小天橋（廻旋橋）。全長 36.63 m・幅 3.50 m。中央の橋脚を軸に 90° 回る。中央の盛り上がりと岸の形は写真からの見積もり */
const L = 18.3,
  SHIP = -9.4,
  RED = '#a5392c',
  RED2 = '#8c2f26';
const zAt = (x: number): number => {
  const a = Math.abs(x);
  return a <= L ? 2.35 + 1.15 * (1 - (x / L) ** 2) : a < 40 ? mix(2.35, 2.0, (a - L) / 21.7) : 2.0;
};
export const kaisen: Bridge = {
  span: 34,
  shipX: SHIP,
  rope: true,
  sky: { a: -118, e: 38, x: [-28, 28], y: [52, 14], z: 5, p: { a: -138, e: 42, x: [-31, 24] } },
  marks: [{ t: '回転の軸', c: 'h', at: () => [0, 0, 3.2], x: 0, y: -40 }],
  say: { open: '橋が回る', close: '橋が回って閉じる', gate: 'ロープを張って止める', lift: 'ロープを外して通行再開' },
  spec: {
    reach: 82,
    stop: 20.4,
    gate: 19.4,
    open: 13,
    close: 13,
    shipV: 4.6,
    shipFar: 104,
    hold: 30,
    ships: [{ len: 21 }],
    lanes: [
      { kind: 'walk', dir: 1, off: 0.8, every: 2.4, v: 1.6 },
      { kind: 'walk', dir: -1, off: 0.8, every: 2.6, v: 1.6 },
      { kind: 'bike', dir: 1, off: 0.2, every: 17, v: 3 },
    ],
  },
  look: {
    water: [0.065, 0.12, 0.075],
    ripple: 0.3,
    sunDir: [-0.55, -0.5, 0.66],
    ground: [0.2, 0.22, 0.16],
    horizon: [0.68, 0.79, 0.88],
  },
  shade: { at: [0, 0, 3], r: 56 },
  views: {
    shore: { eye: [-33, -39, 13], at: [0, 1, 2.2], fov: 0.72 },
    ship: { eye: [2, -55, 11], at: [-3, 0, 2.6], fov: 0.78 },
    deck: { eye: [-33.5, -1.1, 5.4], at: [0, 0.6, 2.4], fov: 0.86 },
  },
  mech: {
    eye: [-18.4, -33.6, 21.6],
    at: [0, -1.2, 1.2],
    fov: 0.72,
    tall: { eye: [-52, -62, 46], at: [0, 0, 0.5], fov: 0.5 },
  },
  path: (dir, s, off) => {
    const x = dir * s;
    return { p: [x, dir * off, zAt(x)], a: dir > 0 ? 0 : Math.PI };
  },
  cars: ['car'],
  ships: () => [tour(21, '#f3f4f1', '#3a78a8')],
  gates: [
    { at: [-19.4, -1.75, 2.35], dir: [0, 1, 0], len: 3.5 },
    { at: [19.4, 1.75, 2.35], dir: [0, -1, 0], len: 3.5 },
  ],
  lights: [],
  build() {
    const m = new Mesh(),
      d = new Mesh(),
      r = rng(1960);
    const rail = (M: Mesh, xs: number[], y: number) => {
      for (let i = 1; i < xs.length; i++) {
        const a = xs[i - 1],
          b = xs[i],
          za = zAt(a),
          zb = zAt(b);
        M.beam([a, y, za + 0.95], [b, y, zb + 0.95], 0.13, 0.11, RED);
        M.beam([a, y, za + 0.5], [b, y, zb + 0.5], 0.07, 0.09, RED);
        M.box(a - 0.07, a + 0.07, y - 0.07, y + 0.07, za - 0.05, za + 1.02, RED2);
      }
    };
    const deck = (M: Mesh, x0: number, x1: number, n: number) => {
      const xs = Array.from({ length: n + 1 }, (_, i) => mix(x0, x1, i / n));
      for (let i = 0; i < n; i++) {
        const a = xs[i],
          b = xs[i + 1],
          za = zAt(a),
          zb = zAt(b);
        const q = (y0: number, z0: number, y1: number, z1: number, c: string) =>
          M.quad([a, y0, za + z0], [b, y0, zb + z0], [b, y1, zb + z1], [a, y1, za + z1], c);
        q(-1.75, 0, 1.75, 0, '#9d968a');
        q(-1.95, -0.55, -1.95, 0.08, RED);
        q(1.95, 0.08, 1.95, -0.55, RED);
        q(-1.95, 0.08, -1.75, 0.08, RED2);
        q(1.75, 0.08, 1.95, 0.08, RED2);
        q(1.95, -0.55, -1.95, -0.55, '#6d6458');
        for (const y of [-1.1, 1.1]) {
          q(y - 0.16, -1.25, y - 0.16, -0.5, '#7b7061');
          q(y + 0.16, -0.5, y + 0.16, -1.25, '#7b7061');
          q(y + 0.16, -1.25, y - 0.16, -1.25, '#6b6154');
        }
      }
      for (const y of [-1.85, 1.85]) rail(M, xs, y);
    };
    deck(d, -L + 0.06, L - 0.06, 24);
    for (const x of [-L + 0.06, L - 0.06])
      d.box(x - 0.02, x + 0.02, -1.75, 1.75, zAt(L) - 1.1, zAt(L) - 0.02, '#6d6458');
    d.as(METAL, () => d.rod([0, 0, 1.5], [0, 0, 2.5], 1.5, '#5b5852', 22, 1.5, true));
    /* 中央の橋脚と、両端を受ける橋脚 */
    m.shell(() => {
      m.rod([0, 0, -4], [0, 0, 1.0], 2.3, '#b7b09f', 24, 2.5, true);
      m.rod([0, 0, 1.0], [0, 0, 1.55], 2.75, '#c4bdac', 24, 2.75, true);
    });
    for (const s of [-1, 1]) {
      m.box(s * 19.3 - 0.7, s * 19.3 + 0.7, -1.4, 1.4, -4, 0.3, '#b7b09f');
      m.block(
        0.3,
        [s * 19.3 - 0.7, s * 19.3 + 0.7, -1.4, 1.4],
        1.2,
        [s * 19.3 - 1.1, s * 19.3 + 1.1, -2.4, 2.4],
        '#c4bdac',
      );
    }
    deck(m, -31, -L - 0.06, 8);
    deck(m, L + 0.06, 27, 5);
    /* 岸。左は文殊の町、右は松の並ぶ砂州 */
    for (const s of [-1, 1]) {
      const e = s < 0 ? 29 : 25,
        n = 40;
      for (let i = 0; i < n; i++) {
        const y0 = mix(-320, 320, i / n),
          y1 = mix(-320, 320, (i + 1) / n),
          k = (y: number) => e + (s < 0 ? 0 : Math.sin(y * 0.05) * 2.5 + Math.abs(y) * 0.03),
          f = (a: V3, b: V3, c: V3, g: V3, col: string) => (s > 0 ? m.quad(b, a, g, c, col) : m.quad(a, b, c, g, col));
        if (s < 0) {
          f([-k(y0), y0, -3], [-k(y1), y1, -3], [-k(y1), y1, 1.9], [-k(y0), y0, 1.9], '#a8a291');
          f([-k(y0), y0, 1.9], [-k(y1), y1, 1.9], [-420, y1, 2.2], [-420, y0, 2.2], '#a9a496');
        } else {
          f([k(y0) - 5, y0, -1], [k(y1) - 5, y1, -1], [k(y1) + 2, y1, 1.6], [k(y0) + 2, y0, 1.6], '#cdbd97');
          f([k(y0) + 2, y0, 1.6], [k(y1) + 2, y1, 1.6], [k(y1) + 62, y1, 1.9], [k(y0) + 62, y0, 1.9], '#8f8a62');
          f([k(y0) + 62, y0, 1.9], [k(y1) + 62, y1, 1.9], [k(y1) + 72, y1, -1], [k(y0) + 72, y0, -1], '#cdbd97');
        }
      }
    }
    m.box(24, 90, -1.9, 1.9, 1, 1.98, '#cbbf9f');
    m.box(-420, -30.5, -2.6, 2.6, 1.2, 1.99, '#bdb7a8');
    m.box(-50, -44, -320, 320, 1.9, 1.96, '#85868a');
    for (let i = 0; i < 130; i++) {
      const x = 31 + r() * 52,
        y = (r() < 0.5 ? -1 : 1) * (4.5 + r() * 210);
      pine(m, x + Math.abs(y) * 0.03, y, 1.8, 3.4 + r() * 2.6, i);
    }
    for (let i = 0; i < 14; i++)
      if (i % 2 || i > 8) pine(m, -32 - r() * 6, (i % 2 ? 1 : -1) * (9 + i * 7), 2, 2.6 + r() * 1.4, i + 700);
    for (let i = 0; i < 13; i++) {
      const y = -150 + i * 25 + r() * 5;
      if (Math.abs(y) < 9) continue;
      house(
        m,
        -59 - r() * 4,
        y,
        2,
        13,
        12 + r() * 5,
        2 + (r() < 0.25 ? 2 : 0),
        ['#e9e2d2', '#cdb99a', '#ddd6c8', '#b9a487'][i % 4],
        ['#4c555b', '#565d5f', '#5a4a42'][i % 3],
        r() < 0.6 ? 'gable' : 'gableY',
        2.9,
      );
      house(m, -84 - r() * 8, y + 9, 2, 14, 13, 2, '#dcd4c4', '#525a5e', 'gable', 2.9);
    }
    /* 石の輪の灯籠（智恵の輪） */
    for (let i = 0; i < 20; i++) {
      const p = (k: number): V3 => [-33.5, -8 + 0.75 * Math.cos((k / 20) * TAU), 4.2 + 0.75 * Math.sin((k / 20) * TAU)];
      m.rod(p(i), p(i + 1), 0.2, '#b9b4a8', 7);
    }
    m.box(-33.9, -33.1, -8.5, -7.5, 1.9, 3.35, '#aaa598');
    m.box(-34, -33, -8.6, -7.4, 4.95, 5.2, '#aaa598');
    for (const [x, y, h, k] of [
      [-300, 900, 190, 420],
      [-900, 300, 240, 560],
      [350, 1100, 160, 520],
      [900, -200, 150, 480],
      [-400, -900, 210, 520],
    ])
      m.ball([x, y, -12], 1, '#5e7a5c', 20, 7, [k, k * 0.7, h]);
    return {
      still: m,
      parts: { deck: d },
      pose: (o) => ({ deck: [RZ((o * Math.PI) / 2)] }),
      /* 中央の橋脚を軸に 90° 回ることと電動であることは資料で確かめた。モーターと歯車の置き場所は資料がなく、描かない */
      works: () => {
        const ring = made((w) => {
            w.rod([0, 0, 1.55], [0, 0, 1.9], 2.1, '#888888', 40);
            w.rod([0, 0, 1.55], [0, 0, 1.9], 1.6, '#888888', 40);
          }),
          axis = made((w) => {
            w.rod([0, 0, -0.6], [0, 0, 3.4], 0.34, '#888888', 18, 0.34, true);
          }),
          spoke = made((w) => {
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * TAU;
              w.beam(
                [Math.cos(a) * 0.34, Math.sin(a) * 0.34, 1.72],
                [Math.cos(a) * 1.6, Math.sin(a) * 1.6, 1.72],
                0.1,
                0.1,
                '#888888',
              );
            }
          });
        return {
          parts: {
            ring: { mesh: ring, tone: HOLD },
            axis: { mesh: axis, tone: HOLD },
            spoke: { mesh: spoke, tone: HOLD },
          },
          pose: (o) => {
            const m = [RZ((o * Math.PI) / 2)];
            return { ring: [ident()], axis: m, spoke: m };
          },
          ropes: (o) => {
            const r = L - 0.3,
              z = 1.0,
              e = (o * Math.PI) / 2;
            return [0, Math.PI].flatMap((k) => {
              const p = arc([0, 0, z], [1, 0, 0], [0, 1, 0], r, k, k + Math.PI / 2, 30),
                t = k + Math.PI / 2,
                h = (s: number): V3 => [Math.cos(t - 0.075) * (r + s), Math.sin(t - 0.075) * (r + s), z];
              return [
                { tone: DRIVE, run: e * r, p },
                { tone: DRIVE, p: [h(0.8), [Math.cos(t) * r, Math.sin(t) * r, z] as V3, h(-0.8)] },
              ];
            });
          },
        };
      },
    };
  },
};
