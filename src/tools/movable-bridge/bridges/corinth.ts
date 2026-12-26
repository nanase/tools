import { type Bridge, DRIVE, FRAME, straight } from '../bridge';
import { chain, R, rng, T, type V3 } from '../math';
import { METAL, Mesh } from '../mesh';
import { tour, yacht } from '../ships';
import { house, lamp, tree } from '../town';
import { drum, made, pulley } from '../works';

/** コリントス運河の沈む橋（ポシドニア側）。長さ 33 m・幅 7 m。桁の高さや岸の形は写真からの見積もり */
const X = 16.5,
  Z = 2.5,
  DEEP = 11;
export const corinth: Bridge = {
  span: 30,
  sky: { a: -118, e: 40, x: [-34, 34], y: [52, 8], z: 5, p: { a: -140, e: 44, x: [-27, 27] } },
  marks: [{ t: '四隅の巻き上げ機', c: 'd', at: () => [-16.4, -6.6, 2.7], x: 52, y: 72 }],
  say: { open: '橋が沈む', close: '橋が浮き上がる' },
  spec: {
    reach: 95,
    stop: 25,
    gate: 22,
    open: 11,
    close: 11,
    shipV: 4.6,
    shipFar: 92,
    hold: 26,
    ships: [{ len: 24 }, { len: 13 }],
    lanes: [
      { kind: 'car', dir: 1, off: -1.65, every: 7, v: 6.5 },
      { kind: 'car', dir: -1, off: -1.65, every: 8, v: 6.5 },
      { kind: 'walk', dir: 1, off: -3.0, every: 26, v: 1.5 },
      { kind: 'walk', dir: -1, off: -3.0, every: 24, v: 1.5 },
    ],
  },
  look: {
    water: [0.02, 0.24, 0.28],
    clear: 0.22,
    ripple: 0.42,
    sunDir: [-0.35, -0.7, 0.62],
    sun: [2.8, 2.5, 2.05],
    ground: [0.36, 0.32, 0.25],
    horizon: [0.7, 0.8, 0.87],
  },
  shade: { at: [0, 0, 2], r: 62 },
  views: {
    shore: { eye: [-30, -38, 12], at: [3, 0, 0.5], fov: 0.72 },
    ship: { eye: [8.5, -56, 13], at: [-1, 4, 1.5], fov: 0.78 },
    deck: { eye: [-34, -7, 6.2], at: [0, 0.5, 0.2], fov: 0.8 },
  },
  mech: {
    eye: [-21, -34, 19],
    at: [0, 0, -2.4],
    fov: 0.66,
    tall: { eye: [-66, -39, 39], at: [-1.6, 0, -2.5], fov: 0.5 },
  },
  path: straight(() => Z),
  cars: ['car', 'car', 'van'],
  ships: () => [tour(24), yacht(13)],
  gates: [
    { at: [-22, -4.4, Z], dir: [0, 1, 0], len: 8.4 },
    { at: [22, 4.4, Z], dir: [0, -1, 0], len: 8.4 },
  ],
  lights: [
    { at: [-23, -5.4, Z], face: [-1, 0, 0] },
    { at: [23, 5.4, Z], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      d = new Mesh(),
      r = rng(88),
      sand = '#b79c74',
      cliff = '#a5835c',
      road = '#8b8b86',
      conc = '#c9c4b6';
    for (const s of [-1, 1]) {
      const a = (x: number) => s * x,
        q = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: string, t = c) =>
          m.box(Math.min(a(x0), a(x1)), Math.max(a(x0), a(x1)), y0, y1, z0, z1, c, t);
      /* 岸。水ぎわは切り立ち、奥へゆるく高くなる */
      for (const [y0, y1] of [
        [-420, -9],
        [9, 420],
      ] as const) {
        const n = 26;
        for (let i = 0; i < n; i++) {
          const p = y0 + ((y1 - y0) * i) / n,
            e = y0 + ((y1 - y0) * (i + 1)) / n,
            k = (y: number) => 13.2 + Math.sin(y * 0.13 + s) * 0.9 + Math.sin(y * 0.41) * 0.35,
            h = (y: number) => 2.1 + Math.min(5, Math.abs(y) * 0.02) + Math.sin(y * 0.21 + s * 2) * 0.35;
          const V = (x: number, y: number, z: number): V3 => [a(x), y, z];
          const face = (A: V3, B: V3, C: V3, D: V3, c: string) =>
            s > 0 ? m.quad(D, C, B, A, c) : m.quad(A, B, C, D, c);
          face(V(k(p), p, -3), V(k(e), e, -3), V(k(e) + 1.3, e, h(e)), V(k(p) + 1.3, p, h(p)), cliff);
          face(
            V(k(p) + 1.3, p, h(p)),
            V(k(e) + 1.3, e, h(e)),
            V(60, e, h(e) + 1),
            V(60, p, h(p) + 1),
            i % 2 ? sand : '#b0986f',
          );
          face(V(60, p, h(p) + 1), V(60, e, h(e) + 1), V(420, e, h(e) + 9), V(420, p, h(p) + 9), '#8f9468');
        }
      }
      q(X + 0.15, 420, -9, 9, -3, Z - 0.02, conc, '#bdb39d');
      q(X + 0.15, 420, -3.5, 3.5, Z - 0.02, Z, road);
      m.shell(() => {
        for (const y of [-6.2, 6.2]) {
          q(X - 2.4, X + 2.2, y - 1.6, y + 1.6, -1.2, Z - 0.1, '#e4e2cf');
          for (let i = 0; i < 7; i++) {
            const w = 0.34,
              x0 = -1.4 + i * 0.44 - 0.2;
            const yy = y + x0,
              xf = a(X - 2.42),
              o = -s;
            const A = [xf + o * 0.02, yy, -0.2],
              B = [xf + o * 0.02, yy + w, -0.2],
              C = [xf + o * 0.02, yy + w + 0.55, 2.2],
              D = [xf + o * 0.02, yy + 0.55, 2.2];
            const cl = (v: number[]): V3 => [v[0], Math.min(y + 1.58, Math.max(y - 1.58, v[1])), v[2]];
            o > 0 ? m.quad(cl(A), cl(B), cl(C), cl(D), '#26261f') : m.quad(cl(D), cl(C), cl(B), cl(A), '#26261f');
          }
          const yo = y < 0 ? y - 1.62 : y + 1.62;
          for (let i = 0; i < 8; i++) {
            const x0 = X - 2.3 + i * 0.58,
              cx = (v: number) => a(Math.min(X + 2.2, Math.max(X - 2.4, v)));
            const P = [
              [cx(x0), yo, -0.2],
              [cx(x0 + 0.3), yo, -0.2],
              [cx(x0 + 0.9), yo, 2.3],
              [cx(x0 + 0.6), yo, 2.3],
            ] as const;
            y < 0 === s > 0 ? m.quad(P[0], P[1], P[2], P[3], '#26261f') : m.quad(P[3], P[2], P[1], P[0], '#26261f');
          }
        }
        for (const y of [-6.2, 6.2]) q(X - 1.8, X + 1.4, y - 0.95, y + 0.95, Z - 0.1, Z + 1.5, '#35537e');
      });
      q(X + 2.4, X + 5.4, 5.4, 7.4, Z, Z + 1.7, '#e9e9e2');
      m.panes('y', 5.4, -1, a(X + 2.6), a(X + 5.2), Z + 0.7, Z + 1.5, 2, 1, 0.9, 0.6);
      m.as(METAL, () => m.rod([a(X - 0.6), -6.2, Z], [a(X - 0.6), -6.2, Z + 9], 0.1, '#e9ecec', 8, 0.07));
      lamp(m, a(27), 5.6, Z, 8, [0, -1, 0]);
      lamp(m, a(46), -5.6, Z, 8, [0, 1, 0]);
      lamp(m, a(66), 5.6, Z, 8, [0, -1, 0]);
      for (let i = 0; i < 95; i++) {
        const x = 24 + r() * 130,
          y = (r() < 0.5 ? -1 : 1) * (12 + r() * 170);
        if (x < 40 && y < 0 && y > -52) continue;
        tree(
          m,
          a(x),
          y,
          2.4 + x * 0.015 + Math.abs(y) * 0.012,
          2.1 + r() * 2.4,
          i + (s > 0 ? 400 : 0),
          r() < 0.5 ? '#5d7440' : '#6c7d4a',
          '#74884f',
        );
      }
      for (let i = 0; i < 26; i++)
        m.ball(
          [a(14.6 + r() * 2.5), (r() < 0.5 ? -1 : 1) * (10 + r() * 90), 0.2 + r()],
          0.4 + r() * 0.8,
          '#b8a384',
          6,
          4,
          [1.2, 1, 0.7],
        );
    }
    /* 水ぎわの食堂と、奥の家 */
    m.box(22, 34, 15, 25, 0, 6.2, '#efe9dc', '#b5573c');
    m.gable(22, 34, 15, 25, 6.2, 2, '#b0563a', '#efe9dc');
    m.panes('y', 15, -1, 22.5, 33.5, 3, 5.6, 4, 1, 1.9, 1.8);
    m.panes('x', 22, -1, 15.5, 24.5, 3, 5.6, 3, 1, 1.9, 1.8);
    for (let i = 0; i < 4; i++) {
      const y = 14.5 + i * 3;
      m.rod([17.6, y, 2.4], [17.6, y, 4.7], 0.05, '#e8e8e2', 6);
      m.rod([17.6, y, 4.3], [17.6, y, 5.1], 1.5, i % 2 ? '#f0ead8' : '#d9683c', 10, 0.05);
      m.rod([17.6, y, 2.3], [17.6, y, 3.1], 0.5, '#f3f3ee', 10, 0.5, true);
    }
    house(m, -42, 19, 3, 11, 9, 1, '#e9dcc4', '#b0563a', 'gable');
    house(m, -38, 60, 3.6, 12, 9, 2, '#efe6d3', '#b0563a', 'gable');
    house(m, 56, -60, 3.8, 13, 10, 2, '#e6d8bd', '#a9543a', 'gable');
    for (const [x, y, h, w] of [
      [-700, 900, 150, 520],
      [200, 1100, 210, 620],
      [900, 800, 130, 460],
      [-900, -700, 120, 520],
      [500, -1000, 170, 560],
    ])
      m.ball([x, y, -20], 1, '#8b9284', 18, 8, [w, w * 0.6, h]);
    /* 沈む桁。2 本の車線を手すりで分ける */
    d.as(METAL, () => {
      const g = '#5f6f2b',
        gy = '#c9b52a',
        k = '#33382a';
      for (const y of [-3.55, 3.55]) {
        d.box(-X, X, y - 0.12, y + 0.12, -1.55, 0.1, g);
        d.box(-X, X, y - 0.28, y + 0.28, 0.06, 0.16, k);
        d.box(-X, X, y - 0.28, y + 0.28, -1.62, -1.5, k);
        const o = Math.sign(y);
        for (let i = 0; i < 14; i++) {
          const x = -X + ((i + 0.5) / 14) * 2 * X;
          d.box(x - 1.19, x - 1.07, y - 0.24, y + 0.24, -1.5, 0.06, k);
          const e = y + o * 0.13,
            A = [x - 1, e, -1.4] as const,
            B = [x + 1.05, e, -1.4] as const,
            C = [x + 1.05, e, -0.05] as const;
          o < 0 ? d.tri(A, B, C, gy) : d.tri(A, C, B, gy);
        }
      }
      for (let i = 0; i <= 14; i++)
        d.box(-X + (i / 14) * 2 * X - 0.1, -X + (i / 14) * 2 * X + 0.1, -3.5, 3.5, -0.9, -0.25, k);
      d.box(-X, X, -3.45, 3.45, -0.25, 0, '#5e5f5a', '#777771');
      for (const y of [-2.75, -0.5, 0.5, 2.75]) {
        d.rod([-X, y, 0.75], [X, y, 0.75], 0.06, '#d6d8d0', 6);
        d.rod([-X, y, 0.42], [X, y, 0.42], 0.045, '#d6d8d0', 6);
        for (let i = 0; i <= 16; i++) {
          const x = -X + 0.2 + (i / 16) * (2 * X - 0.4);
          d.box(x - 0.05, x + 0.05, y - 0.05, y + 0.05, 0, 0.78, '#d6d8d0');
        }
      }
    });
    return {
      still: m,
      parts: { deck: d },
      pose: (o) => ({ deck: [T(0, 0, Z - o * DEEP)] }),
      /* 四隅に巻き上げ機があることは cromwell-intl.com、四隅の小屋は写真で確かめた。ドラムとロープの通り道は見積もり */
      works: () => {
        const cs = [-1, 1].flatMap((s) => [-1, 1].map((e) => [s, e] as const)),
          RD = 0.55,
          RP = 0.4,
          lx = X - 0.7,
          ly = 4.2;
        const lug = made((w) => {
          for (const [s, e] of cs)
            w.box(s * lx - 0.3, s * lx + 0.3, e > 0 ? 3.6 : -4.45, e > 0 ? 4.45 : -3.6, -0.5, -0.1, '#888888');
        });
        return {
          parts: {
            drum: { mesh: drum(RD, 1.5), tone: DRIVE },
            pul: { mesh: pulley(RP, 0.22), tone: DRIVE },
            lug: { mesh: lug, tone: DRIVE },
          },
          pose: (o) => ({
            drum: cs.map(([s, e]) =>
              chain(T(s * (lx + 0.6), e * 6.2, Z + 0.75), R([0, 0, 1], Math.PI / 2), R([0, 1, 0], (e * o * DEEP) / RD)),
            ),
            pul: cs.map(([s, e]) =>
              chain(T(s * lx, e * (ly + RP), Z + 0.95), R([0, 0, 1], Math.PI / 2), R([0, 1, 0], (e * o * DEEP) / RP)),
            ),
            lug: [T(0, 0, Z - o * DEEP)],
          }),
          sea: 0.62,
          ropes: (o) => [
            ...(o > 0.04
              ? [
                  {
                    tone: FRAME,
                    run: 0,
                    p: [
                      [-X, -3.5, Z],
                      [X, -3.5, Z],
                      [X, 3.5, Z],
                      [-X, 3.5, Z],
                      [-X, -3.5, Z],
                    ] as V3[],
                  },
                ]
              : []),
            ...cs.map(([s, e]) => {
              const z = Z + 0.95,
                c = Array.from({ length: 5 }, (_, i): V3 => {
                  const a = (i / 4) * (Math.PI / 2);
                  return [s * lx, e * (ly + RP - RP * Math.cos(a)), z + RP * Math.sin(a)];
                });
              return {
                tone: DRIVE,
                run: -o * DEEP,
                p: [[s * lx, e * ly, Z - o * DEEP - 0.1] as V3, ...c, [s * lx, e * 6.2, Z + 0.75 + RD] as V3],
              };
            }),
          ],
        };
      },
    };
  },
};
