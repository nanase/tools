import { type Bridge, DRIVE, FRAME, HOLD, straight } from '../bridge';
import { apply, chain, FLIP, ident, mix, mul, R, RA, rng, T, type V3 } from '../math';
import { GLASS, METAL, Mesh } from '../mesh';
import { tallship, tour } from '../ships';
import { house, lamp, tree } from '../town';
import { arc, gear, made, rim, teeth } from '../works';

/** タワーブリッジ。塔の間 61 m・塔の高さ 65 m・歩廊は水面から 44 m。回転軸は橋脚の面から 4.0 m 内側、路面の 1.7 m 下 */
const H = 30.5,
  Z = 9.6,
  C = 41,
  A = 82 * (Math.PI / 180);
const STONE = '#c9bfa6',
  SLATE = '#566270',
  BLUE = '#4d8fc0',
  WHITE = '#e9edee';
export const tower: Bridge = {
  span: 78,
  sky: { a: -122, e: 36, x: [-92, 92], y: [96, 10], z: 52, p: { a: -138, e: 41, x: [-70, 70], y: [116, 10] } },
  marks: [
    { t: '油圧で回る歯車', c: 'd', at: () => [-48.05, -8.7, 8.7], x: -8, y: 92, sx: -40, sy: 96 },
    {
      t: 'おもり',
      c: 'h',
      at: (o) => apply(RA([-34.5, 0, 7.9], [0, 1, 0], -o * A), [-46.2, -8, 6.6]),
      x: 104,
      y: 66,
      sx: 112,
      sy: 44,
    },
  ],
  say: { open: '橋が跳ね上がる', close: '橋が下りる' },
  spec: {
    reach: 190,
    stop: 40,
    gate: 37,
    open: 12,
    close: 12,
    shipV: 9,
    shipFar: 210,
    hold: 62,
    ships: [{ len: 49 }, { len: 40 }],
    lanes: [
      { kind: 'car', dir: 1, off: 2.6, every: 4.2, v: 9 },
      { kind: 'car', dir: -1, off: 2.6, every: 4.6, v: 9 },
      { kind: 'walk', dir: 1, off: 6.6, every: 5, v: 1.7 },
      { kind: 'walk', dir: -1, off: 6.6, every: 5.5, v: 1.7 },
    ],
  },
  look: {
    water: [0.075, 0.125, 0.115],
    ripple: 0.55,
    sunDir: [-0.42, -0.72, 0.55],
    fogNear: 320,
    fogFar: 1700,
    horizon: [0.68, 0.77, 0.84],
  },
  shade: { at: [0, 0, 18], r: 135 },
  views: {
    shore: { eye: [-86, -118, 22], at: [2, 0, 24], fov: 0.74 },
    ship: { eye: [14, -186, 44], at: [0, 0, 20], fov: 0.62 },
    deck: { eye: [-72, -0.2, 14.6], at: [-20, 0, 14.4], fov: 0.86 },
  },
  mech: { eye: [-17, -61, 20], at: [-33, 0, 8.5], fov: 0.64, tall: { eye: [-17, -84, 25], at: [-37, 0, 6], fov: 0.5 } },
  path: straight(() => Z),
  cars: ['taxi', 'car', 'bus', 'van', 'car'],
  ships: () => [tallship(48), tour(40, '#f2f1ea', '#8b2f2b')],
  gates: [
    { at: [-37, -5.2, Z], dir: [0, 1, 0], len: 10.4 },
    { at: [37, 5.2, Z], dir: [0, -1, 0], len: 10.4 },
  ],
  lights: [
    { at: [-49.5, 5.4, Z], face: [-1, 0, 0] },
    { at: [49.5, -5.4, Z], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      leaf = new Mesh(),
      r = rng(1894);
    const lancet = (x: number, y: number, z: number, w: number, h: number, ax: 'x' | 'y', o: number) => {
      const e = o * 0.07;
      const p = (u: number, v: number): V3 => (ax === 'x' ? [x + e, y + u, z + v] : [x + u, y + e, z + v]);
      const P: V3[] = [p(-w / 2, 0), p(w / 2, 0), p(w / 2, h * 0.7), p(0, h), p(-w / 2, h * 0.7)];
      const fwd = (ax === 'x') === o > 0;
      m.as(GLASS, () => {
        for (let i = 1; i < 4; i++)
          fwd ? m.tri(P[0], P[i], P[i + 1], '#2c3944') : m.tri(P[0], P[i + 1], P[i], '#2c3944');
      });
    };
    for (const s of [-1, 1]) {
      const cx = s * C,
        W = 6.6,
        D = 8.6;
      /* 橋脚。上流と下流の側をとがらせる */ m.shell(() => {
        m.prism(
          [
            [cx - 10.6, -20],
            [cx, -30],
            [cx + 10.6, -20],
            [cx + 10.6, 20],
            [cx, 30],
            [cx - 10.6, 20],
          ],
          -8,
          6.2,
          '#b3aa94',
          '#c3baa2',
        );
        m.prism(
          [
            [cx - 11.1, -20.3],
            [cx, -30.8],
            [cx + 11.1, -20.3],
            [cx + 11.1, 20.3],
            [cx, 30.8],
            [cx - 11.1, 20.3],
          ],
          6.2,
          7,
          '#cfc6af',
        );
        m.box(cx - 10.6, cx + 10.6, -11, 11, 7, Z - 0.25, STONE);
        m.box(cx - 10.4, cx + 10.4, -9.2, 9.2, Z - 0.25, Z - 0.02, '#8a8c8b');
        m.box(cx - 10.4, cx + 10.4, -5.2, 5.2, Z - 0.03, Z, '#5a5f63');

        /* 塔。車道の上はアーチで抜ける */
        for (const y of [-1, 1]) m.box(cx - W, cx + W, y > 0 ? 4.9 : -D, y > 0 ? D : -4.9, Z, 21, STONE);
        m.box(cx - W, cx + W, -4.9, 4.9, 18.2, 21, STONE);
        for (const o of [-1, 1]) {
          for (const y of [-1, 1]) {
            const b = [cx + o * W, y * 4.9, 18.2] as V3;
            for (let i = 0; i < 5; i++) {
              const f = (k: number): V3 => [
                cx + o * W,
                y * (4.9 - 4.9 * (1 - Math.cos(((k / 5) * Math.PI) / 2))),
                13.5 + 4.7 * Math.sin(((k / 5) * Math.PI) / 2),
              ];
              y > 0 === o > 0 ? m.tri(b, f(i), f(i + 1), STONE) : m.tri(b, f(i + 1), f(i), STONE);
            }
          }
        }
        const lv = [21, 31, 40.5, 47];
        for (let i = 0; i < 3; i++) {
          m.box(
            cx - W + 0.25 * i,
            cx + W - 0.25 * i,
            -D + 0.25 * i,
            D - 0.25 * i,
            lv[i],
            lv[i + 1],
            i % 2 ? '#cdc3ab' : STONE,
          );
          m.box(cx - W - 0.45, cx + W + 0.45, -D - 0.45, D + 0.45, lv[i] - 0.45, lv[i] + 0.35, '#ded5c0');
        }
        m.box(cx - W - 0.4, cx + W + 0.4, -D - 0.4, D + 0.4, 46.6, 47.5, '#ded5c0');
        for (let i = 0; i < 9; i++)
          for (const o of [-1, 1]) {
            const y = -D + 1.6 + (i / 8) * (2 * D - 3.2);
            m.box(cx + o * W - 0.35, cx + o * W + 0.35, y - 0.5, y + 0.5, 47.5, 48.5, '#ded5c0');
          }
        m.block(47.4, [cx - W + 0.6, cx + W - 0.6, -D + 0.6, D - 0.6], 59.4, [cx - 0.9, cx + 0.9, -2.6, 2.6], SLATE);
        m.box(cx - 1, cx + 1, -2.7, 2.7, 59.4, 60, '#d6c06a');
        m.rod([cx, 0, 60], [cx, 0, 65], 0.35, '#d6c06a', 6, 0.05);
        for (const o of [-1, 1]) {
          for (const [z, h, n] of [
            [23, 6, 3],
            [33, 5.6, 3],
            [42, 3.8, 5],
          ] as const)
            for (let i = 0; i < n; i++)
              lancet(cx + o * W, -4.6 + ((i + 0.5) / n) * 9.2, z, n === 5 ? 1.05 : 1.9, h, 'x', o);
          for (const [z, h, n] of [
            [12.5, 5, 2],
            [23, 6, 3],
            [33, 5.6, 3],
            [42, 3.8, 4],
          ] as const)
            for (let i = 0; i < n; i++)
              lancet(cx - 3.6 + ((i + 0.5) / n) * 7.2, o * D, z, n === 4 ? 0.95 : 1.45, h, 'y', o);
          for (const y of [-1, 1]) {
            const px = cx + o * W,
              py = y * D;
            m.rod([px, py, Z - 2], [px, py, 50], 1.75, '#d3c9b2', 8, 1.75);
            for (const z of [21, 31, 40.5, 47])
              m.rod([px, py, z - 0.4], [px, py, z + 0.4], 2.05, '#e2dac6', 8, 2.05, true);
            m.rod([px, py, 50], [px, py, 50.8], 2.1, '#e2dac6', 8, 2.1, true);
            m.rod([px, py, 50.8], [px, py, 58.6], 1.7, SLATE, 8, 0.06);
            m.ball([px, py, 58.9], 0.3, '#d6c06a', 6, 4);
          }
          m.gable(cx + o * W - 0.4, cx + o * W + 0.5, -2.4, 2.4, 47.4, 5.2, SLATE, '#d3c9b2', 0.15);
        }
      }); /* 岸側のつり橋。太い鎖の桁が、塔から岸の低い塔へ下がる */
      const x0 = C + W + 1.8,
        x1 = 134;
      m.as(METAL, () => {
        for (const y of [-9.1, 9.1]) {
          const lo = (u: number) => 33.5 * (1 - u) ** 2 + mix(12.2, 24, u ** 3) * u ** 0.35 + (1 - u) * 6.2;
          const up = (u: number) =>
            lo(u) + 1.1 + 3.4 * Math.sin(Math.min(1, u * 1.25) * Math.PI) * (u < 0.8 ? 1 : 0) + (u >= 0.8 ? 0.2 : 0);
          const N = 16;
          const px = (i: number) => s * mix(x0, x1, i / N);
          for (let i = 0; i < N; i++) {
            const a = i / N,
              b = (i + 1) / N;
            m.beam([px(i), y, lo(a)], [px(i + 1), y, lo(b)], 0.7, 0.75, BLUE);
            m.beam([px(i), y, up(a)], [px(i + 1), y, up(b)], 0.7, 0.75, BLUE);
            m.beam([px(i), y, i % 2 ? lo(a) : up(a)], [px(i + 1), y, i % 2 ? up(b) : lo(b)], 0.35, 0.4, WHITE);
            if (i) m.beam([px(i), y, Z + 0.4], [px(i), y, lo(a)], 0.22, 0.22, WHITE);
          }
        }
      });
      const q = (a: number, b: number, y0: number, y1: number, z0: number, z1: number, c: string, t = c) =>
        m.box(Math.min(s * a, s * b), Math.max(s * a, s * b), y0, y1, z0, z1, c, t);
      m.as(METAL, () => {
        q(C + 10.4, 134, -9.4, 9.4, Z - 1.5, Z - 0.05, BLUE, '#8a8c8b');
        for (const y of [-9.3, 9.3]) {
          q(C + 10.4, 134, y - 0.1, y + 0.1, Z, Z + 1.15, BLUE);
          for (let i = 0; i < 20; i++) {
            const x = C + 12 + i * 4.2;
            m.box(s * x - 1.5, s * x + 1.5, y - 0.14, y + 0.14, Z + 0.25, Z + 0.95, WHITE);
          }
        }
      });
      q(C + 10.4, 420, -5.2, 5.2, Z - 0.05, Z, '#5a5f63');
      /* 岸の低い塔と、取り付けの道 */
      for (const y of [-1, 1]) q(132, 141, y > 0 ? 6.4 : -11, y > 0 ? 11 : -6.4, -4, 24, STONE);
      q(132, 141, -6.4, 6.4, 17.5, 24, STONE);
      q(131.6, 141.4, -11.4, 11.4, 24, 24.9, '#ded5c0');
      m.block(24.9, [s * 136.5 - 4, s * 136.5 + 4, -10, 10], 30, [s * 136.5 - 0.6, s * 136.5 + 0.6, -5, 5], SLATE);
      q(141, 420, -10, 10, -4, Z - 0.05, '#b9ad94', '#9b9a94');
      for (const y of [-10, 10]) q(141, 420, y - 0.3, y + 0.3, Z, Z + 1.1, '#cfc6af');
      /* 岸 */
      for (const [y0, y1] of [
        [-700, -10],
        [10, 700],
      ] as const) {
        q(136, 640, y0, y1, -8, 5, '#9d978a', '#a9a698');
        q(135, 137, y0, y1, 5, 6, '#c3bba8');
        q(150, 156, y0, y1, 5, 5.04, '#77797a');
      }
      for (let i = 0; i < 46; i++)
        tree(
          m,
          s * (141 + r() * 5),
          (i % 2 ? 1 : -1) * (16 + Math.floor(i / 2) * 9 + r() * 3),
          5,
          4 + r() * 1.6,
          i + s * 50 + 60,
          '#516a45',
          '#637b52',
        );
      for (const y of [-1, 1]) for (let i = 0; i < 6; i++) lamp(m, s * 142, y * (22 + i * 24), 5, 6, [-s, 0, 0]);
      const cols = ['#c6b79b', '#b7836a', '#d6cdb8', '#a9a59a', '#c8b48f', '#b98e72'];
      for (const y of [-1, 1])
        for (let k = 0; k < 8; k++)
          for (let row = 0; row < 3; row++) {
            const w = 22 + r() * 12,
              d = 20 + r() * 12,
              f = Math.round(4 + r() * 4 + row * 2.4);
            house(
              m,
              s * (178 + row * 42),
              y * (34 + k * 36 + r() * 5),
              5,
              w,
              d,
              f,
              cols[Math.floor(r() * 6)],
              '#7c8086',
              'flat',
              3.4,
            );
          }
    }
    /* 遠くの高い建物 */
    for (const [x, y, w, h, c] of [
      [-330, 420, 46, 150, '#8fa6b5'],
      [-390, 500, 40, 190, '#9fb3bd'],
      [-280, 560, 44, 170, '#7f97a7'],
      [-430, 380, 38, 130, '#a8b7bd'],
      [-240, 640, 40, 210, '#8aa0ae'],
      [360, 520, 40, 120, '#97a9b3'],
    ] as const) {
      m.as(GLASS, () =>
        m.block(
          0,
          [x - w / 2, x + w / 2, y - w / 2, y + w / 2],
          h,
          [x - w * 0.34, x + w * 0.34, y - w * 0.34, y + w * 0.34],
          c,
        ),
      );
    }
    m.as(GLASS, () => m.block(0, [260, 306, 560, 606], 300, [282, 284, 582, 584], '#a9bcc6'));
    /* 高い歩廊 */
    m.shell(() =>
      m.as(METAL, () => {
        for (const y of [-5.6, 5.6]) {
          m.box(-35, 35, y - 1.8, y + 1.8, 42.2, 42.9, BLUE);
          m.box(-35, 35, y - 1.9, y + 1.9, 46.2, 46.9, BLUE, '#a7b4bb');
          for (const e of [-1.75, 1.75]) {
            for (let i = 0; i < 20; i++) {
              const x = -35 + i * 3.5;
              m.beam([x, y + e, 42.8], [x + 3.5, y + e, 46.3], 0.16, 0.22, WHITE);
              m.beam([x, y + e, 46.3], [x + 3.5, y + e, 42.8], 0.16, 0.22, WHITE);
              m.beam([x, y + e, 42.8], [x, y + e, 46.3], 0.2, 0.2, BLUE);
            }
          }
          m.as(GLASS, () => m.box(-35, 35, y - 1.55, y + 1.55, 42.9, 46.2, '#4b5d68'));
        }
      }),
    );
    /* 跳ねる桁。左の 1 枚を作り、右は裏返して使う */
    const px = -(H + 4),
      L = H + 4;
    leaf.as(METAL, () => {
      const dep = (x: number) => mix(4.2, 1.35, Math.min(1, Math.max(0, (x + H) / H)) ** 0.8),
        N = 12;
      for (const y of [-7.7, -2.7, 2.7, 7.7])
        for (let i = 0; i < N; i++) {
          const a = -H - 3.8 + (i / N) * (L - 0.2),
            b = -H - 3.8 + ((i + 1) / N) * (L - 0.2);
          const o = 0.22;
          const q = (yy: number, f: boolean) => {
            const P: V3[] = [
              [a, yy, Z - 0.35],
              [b, yy, Z - 0.35],
              [b, yy, Z - dep(b)],
              [a, yy, Z - dep(a)],
            ];
            f
              ? leaf.quad(P[3], P[2], P[1], P[0], Math.abs(y) > 5 ? BLUE : '#3e7299')
              : leaf.quad(P[0], P[1], P[2], P[3], Math.abs(y) > 5 ? BLUE : '#3e7299');
          };
          q(y - o, true);
          q(y + o, false);
          leaf.quad(
            [a, y - 0.5, Z - dep(a)],
            [a, y + 0.5, Z - dep(a)],
            [b, y + 0.5, Z - dep(b)],
            [b, y - 0.5, Z - dep(b)],
            '#3a6c92',
          );
          if (Math.abs(y) > 5) {
            leaf.beam(
              [a, y + Math.sign(y) * 0.28, Z - 0.7],
              [b, y + Math.sign(y) * 0.28, Z - dep(b) + 0.25],
              0.1,
              0.22,
              WHITE,
            );
            leaf.beam(
              [a, y + Math.sign(y) * 0.28, Z - 0.5],
              [a, y + Math.sign(y) * 0.28, Z - dep(a) + 0.1],
              0.12,
              0.22,
              WHITE,
            );
          }
        }
      for (let i = 0; i <= 10; i++) {
        const x = -H - 3 + i * 3.3;
        leaf.box(x - 0.15, x + 0.15, -8.4, 8.4, Z - 1.15, Z - 0.3, '#3a6c92');
      }
      leaf.box(-H - 3.8, -0.06, -8.9, 8.9, Z - 0.35, Z - 0.04, BLUE, '#8f9190');
      leaf.box(-H - 3.8, -0.06, -5.2, 5.2, Z - 0.05, Z, '#5a5f63');
      for (let i = 0; i < 8; i++) leaf.box(-H + i * 3.9, -H + i * 3.9 + 1.8, -0.07, 0.07, Z, Z + 0.015, '#ecebe4');
      for (const y of [-8.8, 8.8]) {
        leaf.box(-H, -0.1, y - 0.07, y + 0.07, Z + 1.05, Z + 1.2, BLUE);
        for (let i = 0; i < 16; i++)
          leaf.box(-H + i * 1.93, -H + i * 1.93 + 0.12, y - 0.07, y + 0.07, Z, Z + 1.1, BLUE);
        for (let i = 0; i < 15; i++)
          leaf.box(-H + 0.35 + i * 1.93, -H + 1.7 + i * 1.93, y - 0.04, y + 0.04, Z + 0.3, Z + 0.95, WHITE);
      }
      leaf.box(-H - 3.9, -H - 3.4, -8.4, 8.4, Z - 4, Z - 0.3, '#33434f');
    });
    return {
      still: m,
      parts: { leaf },
      pose: (o) => {
        const a = RA([px, 0, Z - 1.7], [0, 1, 0], -o * A);
        return { leaf: [a, mul(FLIP, a)] };
      },
      /* 後ろの桁 15.1 m・おもりの位置・丸い部屋は断面の図（towerbridge.me.uk）、扇形の歯の半径 12.8 m と軸の長さ 14.6 m は Routledge の 1894 年の記述。歯の数と小歯車の置き場所は見積もり */
      works: () => {
        const Q = Z - 1.7,
          D = Math.PI / 180,
          RQ = 12.8,
          RP = 0.75,
          PH = [176.6, 183.4],
          at = (x: number, y: number, z: number): V3 => [px + x, y, Q + z];
        const tail = made((w) => {
          const up: [number, number][] = [
              [0, 1.25],
              [-6.5, 1.15],
              [-9.2, -0.2],
              [-15.1, -0.7],
            ],
            lo: [number, number][] = [
              [-15, -2.2],
              [-9.8, -1.6],
              [-6, -1.1],
              [0, -3.2],
            ];
          for (const y of [-7.7, -2.7, 2.7, 7.7]) {
            rim(
              w,
              [...up, ...lo].map(([x, z]) => [px + x, Q + z] as const),
              y - 0.18,
              y + 0.18,
            );
            for (const [x, a, b] of [
              [-3.2, 1.2, -2.2],
              [-6.3, 1.1, -1.1],
              [-9.5, -0.3, -1.6],
            ])
              w.beam(at(x, y, a), at(x, y, b), 0.2, 0.2, '#888888');
          }
          for (const x of [-3.2, -6.3, -9.5])
            w.beam(at(x, -7.7, x > -9 ? 0.6 : -0.9), at(x, 7.7, x > -9 ? 0.6 : -0.9), 0.3, 0.3, '#888888');
        });
        const weight = made((w) => w.box(px - 15.1, px - 10.9, -8, 8, Q - 2.35, Q - 0.6, '#888888')),
          shaft = made((w) => w.rod(at(0, -7.3 - 0.9, 0), at(0, 7.3 + 0.9, 0), 0.42, '#888888', 16, 0.42, true));
        const quad = made((w) => {
          const out = teeth(RQ, 92 * D, 187 * D, 46, 0.5),
            inn = arc([0, 0, 0], [1, 0, 0], [0, 0, 1], RQ - 0.9, 187 * D, 92 * D, 26).map(
              (p) => [p[0], p[2]] as [number, number],
            );
          for (const y of [-8.4, 8.4]) {
            rim(
              w,
              [...out, ...inn].map(([x, z]) => [px + x, Q + z] as const),
              y - 0.16,
              y + 0.16,
            );
            for (const a of [100, 124, 150, 176])
              w.beam(
                at(0.6 * Math.cos(a * D), y, 0.6 * Math.sin(a * D)),
                at((RQ - 0.9) * Math.cos(a * D), y, (RQ - 0.9) * Math.sin(a * D)),
                0.22,
                0.32,
                '#888888',
              );
          }
        });
        const pin = gear(RP, 9, 0.42, 0.7),
          motor = made((w) => {
            w.rod([0, 0.35, 0], [0, 1.1, 0], 0.16, '#888888', 10);
            w.rod([0, 1.3, 0], [0, 2.8, 0], 0.4, '#888888', 14, 0.4, true);
          });
        const room = made((w) => {
          const p = arc([px, 0, Q], [1, 0, 0], [0, 0, 1], 15.6, 184 * D, 270 * D, 16);
          for (const y of [-9, 9])
            for (let i = 1; i < p.length; i++)
              w.beam([p[i - 1][0], y, p[i - 1][2]], [p[i][0], y, p[i][2]], 0.05, 0.05, '#888888');
        });
        const spot = PH.flatMap((a) =>
          [-8.4, 8.4].map((y): V3 => [px + (RQ + RP) * Math.cos(a * D), y, Q + (RQ + RP) * Math.sin(a * D)]),
        );
        return {
          parts: {
            tail: { mesh: tail, tone: FRAME },
            weight: { mesh: weight, tone: HOLD },
            shaft: { mesh: shaft, tone: HOLD },
            quad: { mesh: quad, tone: DRIVE },
            pin: { mesh: pin, tone: DRIVE },
            motor: { mesh: motor, tone: DRIVE },
            room: { mesh: room, tone: FRAME },
          },
          pose: (o) => {
            const a = RA([px, 0, Q], [0, 1, 0], -o * A),
              b = [a, mul(FLIP, a)],
              g = spot.map((p) => chain(T(p[0], p[1], p[2]), R([0, 1, 0], (o * A * RQ) / RP))),
              k = spot.map((p) => chain(T(p[0], p[1], p[2]), p[1] > 0 ? R([0, 0, 1], Math.PI) : ident()));
            return {
              tail: b,
              weight: b,
              shaft: b,
              quad: b,
              pin: [...g, ...g.map((m) => mul(FLIP, m))],
              motor: [...k, ...k.map((m) => mul(FLIP, m))],
              room: [ident(), mul(FLIP, ident())],
            };
          },
        };
      },
    };
  },
};
