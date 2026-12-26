import { type Bridge, DRIVE, FRAME, HOLD, straight } from '../bridge';
import { chain, ident, mix, R, rng, T, type V3 } from '../math';
import { METAL, Mesh } from '../mesh';
import { barge, tour } from '../ships';
import { house, tree } from '../town';
import { arc, drum, made, pulley } from '../works';

/** 筑後川昇開橋。動く桁 24.2 m が 23 m 上がる。塔は 30 m。路面の高さ（水面から 6 m）と塔・トラスの骨組みは写真からの見積もり */
const L = 12.1,
  Z = 6,
  UP = 23,
  RED = '#cf2f2b',
  RED2 = '#b52522',
  DECK = '#9b8f80';
export const chikugo: Bridge = {
  span: 56,
  sky: { a: -124, e: 34, x: [-46, 46], y: [78, 6], z: 34, p: { a: -140, e: 38, x: [-32, 32] } },
  marks: [
    { t: 'おもり', c: 'h', at: (o) => [-14.4, 0, 33.4 - o * 23], x: 84, y: 4 },
    { t: '巻き上げ機', c: 'd', at: () => [17.6, 0, 14.9], x: -92, y: 52 },
  ],
  say: { open: '橋が上がる', close: '橋が下りる' },
  spec: {
    reach: 128,
    stop: 16,
    gate: 13.4,
    open: 12,
    close: 12,
    shipV: 6,
    shipFar: 150,
    hold: 40,
    ships: [{ len: 34 }, { len: 20 }],
    lanes: [
      { kind: 'walk', dir: 1, off: 0.65, every: 5, v: 1.9 },
      { kind: 'walk', dir: -1, off: 0.65, every: 5.5, v: 1.9 },
    ],
  },
  look: { water: [0.15, 0.125, 0.085], ripple: 0.36, sunDir: [-0.45, -0.66, 0.6], ground: [0.28, 0.27, 0.2] },
  shade: { at: [0, 0, 14], r: 88 },
  views: {
    shore: { eye: [-52, -84, 15], at: [1, 0, 16], fov: 0.72 },
    ship: { eye: [13, -92, 11], at: [-1, 0, 17], fov: 0.84 },
    deck: { eye: [-24.5, 0, 9.3], at: [0, 0, 9.2], fov: 1.0 },
  },
  mech: { eye: [14, -74, 21], at: [2, 0, 21.5], fov: 0.62, tall: { eye: [26, -114, 25], at: [0.8, 0, 20], fov: 0.5 } },
  path: straight(() => Z),
  cars: ['car'],
  ships: () => [barge(34, '#3a5246'), tour(20, '#f4f4f0', '#2f7d6d')],
  gates: [
    { at: [-13, -1.55, Z], dir: [0, 1, 0], len: 3 },
    { at: [13, 1.55, Z], dir: [0, -1, 0], len: 3 },
  ],
  lights: [
    { at: [-14, 1.5, Z], face: [-1, 0, 0] },
    { at: [14, -1.5, Z], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      d = new Mesh(),
      w = new Mesh(),
      r = rng(1935);
    const pier = (x: number, k = 1) => {
      m.block(
        -6,
        [x - 2.7 * k, x + 2.7 * k, -4.6 * k, 4.6 * k],
        Z - 2.1,
        [x - 2 * k, x + 2 * k, -3.7 * k, 3.7 * k],
        '#8d8474',
        '#a69c8a',
      );
      m.box(x - 2.35 * k, x + 2.35 * k, -4.1 * k, 4.1 * k, Z - 2.1, Z - 1.35, '#a69c8a');
    };
    for (const s of [-1, 1]) {
      const b = (p: V3, q: V3, w: number, h: number, c = RED) =>
        m.beam([s * p[0], p[1], p[2]], [s * q[0], q[1], q[2]], w, h, c);
      pier(s * 14.2, 1.15);
      pier(s * 61);
      m.as(METAL, () => {
        /* 塔につながる斜めの骨組みの桁 */
        const x0 = 12.6,
          x1 = 61,
          n = 8,
          st = (x1 - x0) / n,
          top = Z + 7;
        for (const y of [-2.5, 2.5]) {
          b([x0, y, Z - 0.5], [x1, y, Z - 0.5], 0.34, 0.6);
          b([x0 + 1, y, top], [x1 - st, y, top], 0.36, 0.42);
          b([x1 - st, y, top], [x1, y, Z - 0.3], 0.36, 0.4);
          for (let i = 0; i < n; i++) {
            const a = x0 + i * st,
              c = a + st,
              md = a + st / 2;
            if (i < n - 1) {
              b([a, y, Z - 0.3], [md, y, top], 0.24, 0.28);
              b([md, y, top], [c, y, Z - 0.3], 0.24, 0.28);
            }
            if (i) b([a, y, Z - 0.3], [a, y, top], 0.16, 0.18);
          }
        }
        for (let i = 0; i < n; i++) {
          const a = x0 + i * st;
          b([a, -2.5, top], [a, 2.5, top], 0.2, 0.24);
          b([a, -2.5, top], [a + st, 2.5, top], 0.1, 0.12, RED2);
          b([a, -2.5, Z - 0.6], [a, 2.5, Z - 0.6], 0.2, 0.4, RED2);
        }
        /* つり上げる塔。水路側は垂直、岸側は上へ行くほど細い */ m.shell(() => {
          const zt = Z + 30,
            xi = 12.7,
            xo = (z: number) => mix(22.6, 17.4, (z - Z) / 30),
            lv = 7;
          for (const y of [-2.5, 2.5]) {
            b([xi, y, Z - 1], [xi, y, zt], 0.42, 0.42);
            b([xo(Z), y, Z - 1], [xo(zt), y, zt], 0.4, 0.4);
            for (let i = 0; i < lv; i++) {
              const z0 = mix(Z + 0.2, zt, i / lv),
                z1 = mix(Z + 0.2, zt, (i + 1) / lv);
              b([xi, y, z1], [xo(z1), y, z1], 0.24, 0.26);
              b(i % 2 ? [xi, y, z0] : [xo(z0), y, z0], i % 2 ? [xo(z1), y, z1] : [xi, y, z1], 0.2, 0.22);
              b(i % 2 ? [xo(z0), y, z0] : [xi, y, z0], i % 2 ? [xi, y, z1] : [xo(z1), y, z1], 0.12, 0.14);
            }
          }
          for (let i = 2; i <= lv; i++) {
            const z = mix(Z + 0.2, zt, i / lv),
              zp = mix(Z + 0.2, zt, (i - 1) / lv);
            for (const x of [xi, xo(z)]) {
              b([x, -2.5, z], [x, 2.5, z], 0.22, 0.26);
            }
            if (i > 2) {
              b([xo(zp), -2.5, zp], [xo(z), 2.5, z], 0.13, 0.14);
              b([xo(zp), 2.5, zp], [xo(z), -2.5, z], 0.13, 0.14);
            }
          }
          b([xi - 0.6, -3, zt], [xi - 0.6, 3, zt], 0.4, 0.5);
          b([xo(zt) + 0.5, -3, zt], [xo(zt) + 0.5, 3, zt], 0.3, 0.4);
          m.box(
            Math.min(s * (xi - 0.9), s * 18.3),
            Math.max(s * (xi - 0.9), s * 18.3),
            -3.1,
            3.1,
            zt + 0.1,
            zt + 0.3,
            RED2,
          );
          for (const y of [-2.1, 2.1])
            m.rod([s * 13.7, y - 0.14, zt + 1.9], [s * 13.7, y + 0.14, zt + 1.9], 1.7, '#8f2320', 26, 1.7, true);
          for (const y of [-3, 3]) {
            b([xi - 0.8, y, zt + 1.3], [18.2, y, zt + 1.3], 0.06, 0.06);
            for (let i = 0; i < 5; i++)
              b([xi - 0.8 + i * 1.6, y, zt + 0.3], [xi - 0.8 + i * 1.6, y, zt + 1.3], 0.06, 0.06);
          }
          m.rod([s * 16.8, 0, zt + 0.3], [s * 16.8, 0, zt + 4.6], 0.07, '#8f2320', 5);
        });
        for (let i = 0; i < 6; i++) {
          const a = 61 + i * 22;
          for (const y of [-1.4, 1.4]) {
            b([a + 0.2, y, Z - 0.75], [a + 21.8, y, Z - 0.75], 0.3, 1.5, i % 2 ? RED : '#c62b28');
          }
        }
      });
      for (let i = 1; i < 7; i++) pier(s * (61 + i * 22), 0.82);
      m.box(Math.min(s * 12.3, s * 340), Math.max(s * 12.3, s * 340), -1.7, 1.7, Z - 0.16, Z, '#7d7468', DECK);
      for (const y of [-1.65, 1.65]) {
        for (const z of [0.5, 1.15])
          m.box(
            Math.min(s * 12.4, s * 340),
            Math.max(s * 12.4, s * 340),
            y - 0.04,
            y + 0.04,
            Z + z - 0.05,
            Z + z + 0.05,
            '#6d5a48',
          );
        for (let i = 0; i < 60; i++)
          m.box(s * (13 + i * 2) - 0.05, s * (13 + i * 2) + 0.05, y - 0.05, y + 0.05, Z, Z + 1.2, '#6d5a48');
      }
      /* 岸と土手 */
      const fa = (a: V3, b2: V3, c: V3, e: V3, k: string) => (s > 0 ? m.quad(b2, a, e, c, k) : m.quad(a, b2, c, e, k));
      fa([s * 120, -700, -0.4], [s * 120, 700, -0.4], [s * 172, 700, 0.9], [s * 172, -700, 0.9], '#8f8468');
      fa([s * 172, -700, 0.9], [s * 172, 700, 0.9], [s * 188, 700, 5.6], [s * 188, -700, 5.6], '#87955f');
      m.box(Math.min(s * 188, s * 700), Math.max(s * 188, s * 700), -700, 700, 0, 5.6, '#87955f', '#8b9a68');
      m.box(Math.min(s * 190, s * 194), Math.max(s * 190, s * 194), -700, 700, 5.6, 5.64, '#8a8a84');
      for (let i = 0; i < 34; i++) {
        const y = -330 + i * 20 + r() * 6;
        if (Math.abs(y) < 9) continue;
        house(
          m,
          s * (206 + r() * 12),
          y,
          5.6,
          9 + r() * 4,
          9 + r() * 3,
          r() < 0.75 ? 2 : 1,
          ['#e6dfd0', '#d8d5cb', '#c9b79a', '#efeae0'][i % 4],
          ['#4f5a63', '#5c6468', '#6b4a3e'][i % 3],
          r() < 0.5 ? 'gable' : 'gableY',
          2.8,
        );
        if (i % 2) tree(m, s * (198 + r() * 3), y + 9, 5.6, 3 + r() * 2, i + s * 60 + 90, '#48683a', '#5b7b45');
      }
      for (let i = 0; i < 22; i++)
        tree(m, s * (232 + r() * 70), -260 + i * 25, 5.6, 5 + r() * 3, i + s * 70 + 300, '#46663a', '#587a46');
      for (let i = 0; i < 5; i++) {
        const y = -70 + i * 34,
          x = s * (92 + r() * 12);
        m.block(0, [x - 1, x + 1, y - 2.6, y + 2.2], 0.9, [x - 1.2, x + 1.2, y - 2.7, y + 3.4], '#eef0ec', '#c9ccc6');
        m.box(x - 0.6, x + 0.6, y - 1.2, y + 0.4, 0.9, 2.1, '#dfe4e2');
      }
    }
    for (const [x, y, h, k] of [
      [-500, 1300, 150, 700],
      [300, 1500, 190, 800],
      [1000, 1100, 130, 600],
      [-1200, 700, 160, 700],
    ])
      m.ball([x, y, -10], 1, '#7f93a0', 20, 6, [k, k * 0.4, h]);
    m.shell(() =>
      m.as(METAL, () => {
        for (const z of [Z + 25.5, Z + 22])
          for (let i = 0; i < 12; i++) {
            const f = (k: number): V3 => [mix(-12.7, 12.7, k / 12), 2.5, z - 0.9 * (1 - ((k / 12) * 2 - 1) ** 2)];
            m.rod(f(i), f(i + 1), 0.035, '#4a3a38', 4);
          }
      }),
    );
    /* 動く桁 */
    d.as(METAL, () => {
      for (const y of [-1.75, 1.75]) {
        d.box(-L, L, y - 0.13, y + 0.13, -1.6, 0.05, RED);
        d.box(-L, L, y - 0.24, y + 0.24, 0.0, 0.1, RED2);
        d.box(-L, L, y - 0.24, y + 0.24, -1.66, -1.56, RED2);
        for (let i = 0; i <= 14; i++)
          d.box(-L + (i * 2 * L) / 14 - 0.05, -L + (i * 2 * L) / 14 + 0.05, y - 0.22, y + 0.22, -1.6, 0, RED2);
      }
      for (let i = 0; i <= 8; i++) d.box(-L + 0.2 + i * 2.96, -L + 0.4 + i * 2.96, -1.7, 1.7, -0.9, -0.3, RED2);
    });
    d.box(-L, L, -1.68, 1.68, -0.16, 0, '#7d7468', DECK);
    for (const y of [-1.6, 1.6]) {
      for (const z of [0.5, 1.15]) d.box(-L, L, y - 0.04, y + 0.04, z - 0.05, z + 0.05, RED);
      for (let i = 0; i <= 12; i++) d.box(-L + 0.05 + i * 2.0, -L + 0.13 + i * 2.0, y - 0.04, y + 0.04, 0, 1.2, RED);
    }
    /* 釣り合いのおもり。桁と逆に動く */
    w.as(METAL, () => {
      for (const s of [-1, 1]) w.box(s * 15.4 - 1.05, s * 15.4 + 1.05, -1.9, 1.9, -2, 2, '#b02a26');
    });
    const rope = new Mesh();
    rope.as(METAL, () => {
      for (const s of [-1, 1])
        for (const y of [-2.1, 2.1]) rope.rod([s * 12.0, y, 0], [s * 12.0, y, 1], 0.05, '#4d4643', 5);
    });
    const rope2 = new Mesh();
    rope2.as(METAL, () => {
      for (const s of [-1, 1])
        for (const y of [-1.8, 1.8]) rope2.rod([s * 15.4, y, 0], [s * 15.4, y, 1], 0.05, '#4d4643', 5);
    });
    const st = (z0: number, z1: number) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, z1 - z0, 0, 0, 0, z0, 1]),
      TOP = Z + 31.9;
    return {
      still: m,
      parts: { deck: d, wt: w, rope, rope2 },
      pose: (o) => {
        const z = Z + o * UP,
          k = 33.8 - o * UP;
        return { deck: [T(0, 0, z)], wt: [T(0, 0, k)], rope: [st(z, TOP)], rope2: [st(k + 2, TOP)] };
      },
      /* 滑車・20 t のおもり 2 つ・片側だけの 8 t・巻き上げのドラム・水平を保つロープの通り道は、日本機械学会誌 2020 年 12 月号の図 3 で確かめた。寸法は見積もり */
      works: () => {
        const ys = [-2.1, 2.1],
          RS = 1.7,
          RB = 0.6,
          RD = 0.62,
          GX = 12.55,
          GR = 0.45,
          PX = 16.45,
          PR = 0.55,
          HT = 36.6,
          DX = 18.4,
          DZ = 15.4,
          ax: V3 = [1, 0, 0],
          az: V3 = [0, 0, 1];
        const w20 = made((w) => {
            for (const s of [-1, 1]) w.box(s * 15.4 - 1.05, s * 15.4 + 1.05, -1.9, 1.9, -2, 2, '#888888');
          }),
          w8 = made((w) => w.box(14.8, 16.45, -1.1, 1.1, 2, 2.9, '#888888')),
          room = made((w) => w.box(17, 20, -2.2, 2.2, 13.9, 17, '#888888'));
        const fix = made((w) => {
          for (const y of ys) {
            w.box(-12.75, -12.05, y - 0.2, y + 0.2, 32.6, 33.3, '#888888');
            w.box(12.05, 12.75, y - 0.2, y + 0.2, 3.9, 4.6, '#888888');
          }
        });
        const spin = (p: V3, a: number) => chain(T(p[0], p[1], p[2]), R([0, 1, 0], a));
        return {
          hide: ['rope', 'rope2', 'wt'],
          parts: {
            sheave: { mesh: pulley(RS, 0.26), tone: HOLD },
            w20: { mesh: w20, tone: HOLD },
            w8: { mesh: w8, tone: HOLD },
            level: { mesh: pulley(RB, 0.24, 5), tone: FRAME },
            fix: { mesh: fix, tone: FRAME },
            hoist: { mesh: pulley(GR, 0.2, 5), tone: DRIVE },
            back: { mesh: pulley(PR, 0.2, 5), tone: DRIVE },
            drum: { mesh: drum(RD, 3.4), tone: DRIVE },
            room: { mesh: room, tone: DRIVE },
          },
          pose: (o) => {
            const u = o * UP,
              z = Z + u,
              k = 33.8 - u;
            return {
              sheave: ys.flatMap((y) => [spin([-13.7, y, TOP], -u / RS), spin([13.7, y, TOP], u / RS)]),
              w20: [T(0, 0, k)],
              w8: [T(0, 0, k)],
              level: ys.flatMap((y) => [spin([-11.7, y, z - 0.8], -u / RB), spin([11.7, y, z - 0.8], u / RB)]),
              fix: [ident()],
              hoist: [-2.32, 2.32].map((y) => spin([GX, y, HT - 0.4], u / GR)),
              back: [-0.7, 0.7].map((y) => spin([PX, y, HT + 0.9], -u / PR)),
              drum: [spin([DX, 0, DZ], u / RD)],
              room: [ident()],
            };
          },
          ropes: (o) => {
            const u = o * UP,
              z = Z + u,
              k = 33.8 - u,
              H = Math.PI;
            return [
              ...ys.flatMap((y) =>
                [-1, 1].map((s) => ({
                  tone: HOLD,
                  run: u,
                  p: [
                    [s * 12, y, z] as V3,
                    ...arc([s * 13.7, y, TOP], [-s, 0, 0], az, RS, 0, H, 12),
                    [s * 15.4, y, k + 2] as V3,
                  ],
                })),
              ),
              ...ys.map((y) => {
                const e = Math.atan2(RB * 2, 23.4),
                  L = arc([-11.7, y, z - 0.8], ax, az, RB, H, H * 1.5 + e, 7),
                  Q = arc([11.7, y, z - 0.8], ax, az, RB, H / 2 + e, 0, 7);
                return { tone: FRAME, run: -u, p: [[-12.3, y, 33] as V3, ...L, ...Q, [12.3, y, 4.2] as V3] };
              }),
              ...[-2.32, 2.32].map((y) => ({
                tone: DRIVE,
                run: u,
                p: [
                  [GX - GR, y, z - 0.1] as V3,
                  ...arc([GX, y, HT - 0.4], ax, az, GR, H, 0.75, 7),
                  [DX - 0.2, y * 0.62, DZ + RD] as V3,
                ],
              })),
              ...[-0.7, 0.7].map((y) => ({
                tone: DRIVE,
                run: u,
                p: [
                  [PX - PR, y, k + 2.9] as V3,
                  ...arc([PX, y, HT + 0.9], ax, az, PR, H, 0.05, 8),
                  [DX + RD, y, DZ] as V3,
                ],
              })),
            ];
          },
        };
      },
    };
  },
};
