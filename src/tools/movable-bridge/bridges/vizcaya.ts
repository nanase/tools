import { type Bridge, DRIVE, FRAME, HOLD, type Rope } from '../bridge';
import type { FerrySpec } from '../ferry';
import { clamp, ident, type M4, mix, rng, T, type V3 } from '../math';
import { GLASS, METAL, Mesh } from '../mesh';
import { barge, tallship, yacht } from '../ships';
import { hills, house, lamp, lattice, sideBox, tree } from '../town';
import { made } from '../works';

/**
 * ビスカヤ橋。高い桁の中を走る台車が、ワイヤでつったゴンドラを運ぶ。塔 61 m・桁の長さ 160 m と高さ 45 m・
 * つりケーブル 8 本・つり材 70 本・台車の長さ 25 m と車輪 36 個は資料の値。桁の幅とゴンドラの大きさは写真からの見積もり
 */
const X = 80,
  TOP = 61,
  LOW = 45,
  HIGH = 48,
  Z = 4.6,
  /** 岸の端・着いた台の中心・台の長さの半分と幅の半分 */
  EDGE = 70,
  HALF = 9.6,
  DOCK = EDGE - 0.35 - HALF,
  WIDE = 4.5,
  /** 桁の 2 枚の骨組みの、中央からのずれ */
  GY = 4,
  IRON = '#5a3b38',
  IRON2 = '#6b4844',
  WHITE = '#e9ebe8';
const shift = (o: number): number => (o * 2 - 1) * DOCK;
/** 岸では、進む向きの右へ寄る。待つ列と降りる人や車が重ならない */
const aside = (x: number): number => {
  const k = clamp((Math.abs(x) - EDGE - 0.6) / 8);
  return -4 * k * k * (3 - 2 * k);
};
/** つりケーブル。塔の上から、中央を越えた所まで下がる */
const REACH = 110;
const sag = (d: number): number => HIGH + 0.4 + (TOP - HIGH - 0.4) * (1 - d / REACH) ** 2;
/** 台をつる綱の、上の端と下の端（台の中心から） */
const HANG: [V3, V3][] = [-1, 1].flatMap((y) =>
  Array.from({ length: 8 }, (_, i): [V3, V3] => {
    const u = i / 7;
    return [
      [mix(-11.6, 11.6, u), y * 2.9, LOW + 0.2],
      [mix(-HALF + 0.8, HALF - 0.8, i % 2 ? Math.min(1, u + 0.12) : Math.max(0, u - 0.12)), y * WIDE * 0.92, Z + 3],
    ];
  }),
);
const spec: FerrySpec = {
  reach: 150,
  stop: 79.4,
  gate: EDGE,
  open: 18,
  close: 18,
  shipV: 7,
  shipFar: 180,
  hold: 36,
  dock: DOCK,
  half: HALF,
  ride: 18,
  seats: 3,
  heads: 9,
  ships: [{ len: 49 }, { len: 38 }, { len: 13 }],
  lanes: [
    { kind: 'car', dir: 1, off: -1.2, every: 15, v: 7 },
    { kind: 'car', dir: 1, off: 1.2, every: 17, v: 7 },
    { kind: 'car', dir: -1, off: -1.2, every: 16, v: 7 },
    { kind: 'car', dir: -1, off: 1.2, every: 18, v: 7 },
    { kind: 'walk', dir: 1, off: -3.5, every: 5, v: 1.8 },
    { kind: 'walk', dir: -1, off: -3.5, every: 5.4, v: 1.8 },
  ],
};

export const vizcaya: Bridge = {
  span: 105,
  sky: { a: -60, e: 24, x: [-92, 92], y: [70, 10], z: 58, p: { a: -40, e: 34, x: [-84, 84] } },
  marks: [
    { t: '桁の中を走る台車', c: 'd', at: (o) => [shift(o), -3.6, LOW], x: 40, y: -76, sx: 20, sy: -84 },
    { t: 'つりワイヤ', c: 'h', at: (o) => [shift(o) - 8, -3.6, 27], x: -66, y: 8, sx: 60, sy: 40 },
  ],
  say: {
    warn: '船が来た',
    clear: 'ゴンドラは岸に着いて待つ',
    pass: '船が高い桁の下を通る',
    lift: 'ゴンドラがまた動く',
    open: 'ゴンドラが対岸へ渡る',
    close: 'ゴンドラが対岸へ渡る',
  },
  spec,
  look: {
    water: [0.055, 0.1, 0.085],
    ripple: 0.4,
    sunDir: [0.42, -0.66, 0.62],
    horizon: [0.72, 0.8, 0.87],
    fogNear: 420,
    fogFar: 3000,
  },
  shade: { at: [0, 0, 20], r: 122 },
  views: {
    shore: { eye: [44, -122, 33], at: [-8, 0, 25], fov: 0.86 },
    ship: { eye: [16, -150, 20], at: [0, 0, 25], fov: 0.82 },
    deck: { eye: [-104, -10.5, 11], at: [-40, 0, 13], fov: 0.94 },
  },
  mech: {
    eye: [30, -112, 58],
    at: [0, 0, 27],
    fov: 0.9,
    tall: { eye: [40, -190, 84], at: [0, 0, 28], fov: 0.84 },
  },
  path: (dir, s, off) => {
    const x = dir * s,
      a = Math.atan(dir * ((aside(x + 0.1) - aside(x - 0.1)) / 0.2));
    return { p: [x, dir * (off + aside(x)), Z], a: dir > 0 ? a : a + Math.PI };
  },
  cars: ['car', 'car', 'van', 'car'],
  ships: () => [tallship(48), barge(38, '#2c4a63'), yacht(13, '#f0f1ec')],
  gates: [
    { at: [-EDGE - 0.9, 5.2, Z], dir: [0, -1, 0], len: 10.4 },
    { at: [EDGE + 0.9, -5.2, Z], dir: [0, 1, 0], len: 10.4 },
  ],
  lights: [
    { at: [-EDGE - 7, -9.2, Z], face: [-1, 0, 0] },
    { at: [EDGE + 7, 9.2, Z], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      cab = new Mesh(),
      truck = new Mesh(),
      r = rng(1893);
    /* 岸の道と建物 */
    for (const s of [-1, 1]) {
      const q = sideBox(m, s);
      q(EDGE, 420, -420, 420, -4, Z - 0.03, '#9c9484', '#b4b0a5');
      q(EDGE, EDGE + 0.5, -420, 420, Z - 0.6, Z + 0.02, '#857d6e', '#a59d8c');
      q(EDGE + 0.6, 150, -9, 9, Z - 0.02, Z, '#76787a');
      q(96, 107, -420, 420, Z - 0.02, Z - 0.005, '#66696c');
      for (let i = 0; i < 9; i++) q(EDGE + 12 + i * 4, EDGE + 14 + i * 4, -0.08, 0.08, Z, Z + 0.012, '#eceae2');
      for (const y of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          tree(
            m,
            s * (88 + (i % 2) * 3),
            y * (22 + i * 14),
            Z,
            3 + r() * 1.2,
            i + s * 40 + y * 9 + 80,
            '#46673c',
            '#5d7f49',
          );
          if (i % 2) lamp(m, s * (EDGE + 3), y * (18 + i * 14), Z, 6, [s, 0, 0]);
        }
        const wall = ['#bfa288', '#e4dccb', '#93695a', '#d9c3a0', '#a88570', '#efe9dc'];
        for (let i = 0; i < 9; i++) {
          const w = 24 + r() * 5;
          house(
            m,
            s * (124 + r() * 2),
            y * (28 + i * 30),
            Z,
            20,
            w,
            5 + Math.floor(r() * 2),
            wall[Math.floor(r() * 6)],
            '#8f5c4c',
            'gableY',
            3.1,
          );
          house(
            m,
            s * (160 + r() * 8),
            y * (24 + i * 30),
            Z,
            24,
            w,
            6 + Math.floor(r() * 3),
            wall[Math.floor(r() * 6)],
            '#8f5c4c',
            i % 2 ? 'gableY' : 'flat',
            3.1,
          );
        }
        for (let i = 0; i < 8; i++)
          house(
            m,
            s * (205 + (i % 3) * 26),
            y * (30 + i * 38),
            Z + 4,
            26,
            26,
            5 + (i % 4),
            wall[i % 6],
            '#8f5c4c',
            'gable',
            3.1,
          );
      }
    }
    hills(
      m,
      [
        [-520, 900, 130, 420],
        [300, 1300, 110, 640],
        [900, 400, 150, 460],
        [-1000, -100, 160, 520],
      ],
      '#6f8a6c',
    );
    /* 塔・桁・ケーブル */
    m.shell(() =>
      m.as(METAL, () => {
        for (const s of [-1, 1]) {
          for (const y of [-1, 1]) {
            m.box(s * X - 3, s * X + 3, y * 10.6 - 2.6, y * 10.6 + 2.6, Z - 1, Z + 1.2, '#aca595');
            lattice(m, [s * X, y * 10.6, Z + 1.2], [s * X, y * 7.4, LOW - 1], 4, 2.7, 13, IRON, 0.42);
            lattice(m, [s * X, y * 7.4, LOW - 1], [s * X, y * 6.9, TOP], 2.7, 2.2, 5, IRON, 0.38);
          }
          /* 2 本の塔をつなぐ横の骨組み */
          for (const [z, w] of [
            [24, 8.4],
            [LOW - 2, 7],
            [TOP - 0.8, 6.8],
          ])
            for (const e of [-1, 1]) {
              m.beam([s * X + e, -w, z], [s * X + e, w, z], 0.4, 0.5, IRON2);
              m.beam([s * X + e, -w, z - 2], [s * X + e, w, z - 2], 0.4, 0.5, IRON2);
              for (let i = 0; i < 6; i++)
                m.beam(
                  [s * X + e, mix(-w, w, i / 6), z - (i % 2) * 2],
                  [s * X + e, mix(-w, w, (i + 1) / 6), z - ((i + 1) % 2) * 2],
                  0.22,
                  0.22,
                  IRON2,
                );
            }
          for (let i = 0; i < 8; i++) {
            const p = (k: number): V3 => [
              s * X,
              5.6 * Math.cos((k / 8) * Math.PI),
              TOP - 8 + 5.6 * Math.sin((k / 8) * Math.PI),
            ];
            m.beam(p(i), p(i + 1), 0.3, 0.4, IRON2);
          }
          for (const y of [-1, 1])
            for (const k of [0, 1]) {
              /* 塔の後ろを支えるワイヤ */
              m.rod([s * X, y * (6.6 + k * 0.6), TOP], [s * (X + 60), y * (9 + k), Z], 0.13, IRON, 6);
              const at = (d: number): V3 => [
                s * (X - d),
                y * (GY + 0.35 + k * 0.5 + (2.3 * (REACH - d)) / REACH),
                sag(d),
              ];
              for (let i = 0; i < 18; i++) m.rod(at((i / 18) * REACH), at(((i + 1) / 18) * REACH), 0.13, IRON, 6);
              if (!k)
                for (let i = 1; i <= 17; i++) {
                  const p = at(i * 5.4);
                  m.rod(p, [p[0], y * (GY + 0.3), HIGH], 0.045, IRON2, 4);
                }
            }
        }
        /* 桁。2 枚の骨組みと、上の歩道 */
        const n = 40,
          e = X + 3;
        for (const y of [-GY, GY]) {
          for (const z of [LOW, HIGH]) m.box(-e, e, y - 0.28, y + 0.28, z - 0.25, z + 0.25, IRON);
          for (let i = 0; i < n; i++) {
            const a = mix(-e, e, i / n),
              b = mix(-e, e, (i + 1) / n);
            m.beam([a, y, LOW], [a, y, HIGH], 0.2, 0.24, IRON2);
            m.beam([a, y, i % 2 ? LOW : HIGH], [b, y, i % 2 ? HIGH : LOW], 0.2, 0.24, IRON2);
          }
          m.box(-e, e, y * 0.72 - 0.1, y * 0.72 + 0.1, LOW - 0.5, LOW - 0.2, '#8d9294');
        }
        for (let i = 0; i <= n; i++)
          m.beam([mix(-e, e, i / n), -GY, HIGH], [mix(-e, e, i / n), GY, HIGH], 0.2, 0.3, IRON2);
        m.box(-X, X, -1.1, 1.1, HIGH + 0.25, HIGH + 0.4, '#8c7a62');
        for (const y of [-1.1, 1.1]) {
          m.box(-X, X, y - 0.04, y + 0.04, HIGH + 1.45, HIGH + 1.55, IRON2);
          for (let i = 0; i <= 80; i++)
            m.box(-X + i * 2 - 0.04, -X + i * 2 + 0.04, y - 0.04, y + 0.04, HIGH + 0.4, HIGH + 1.5, IRON2);
        }
      }),
    );
    /* 台車。桁の下の方のレールの上を走る */
    truck.as(METAL, () => {
      for (const y of [-2.9, 2.9]) {
        truck.box(-12.5, 12.5, y - 0.25, y + 0.25, LOW - 0.1, LOW + 0.5, '#9aa3a6');
        for (let i = 0; i < 18; i++)
          truck.rod([-12 + i * 1.41, y - 0.18, LOW], [-12 + i * 1.41, y + 0.18, LOW], 0.34, '#3b4144', 10, 0.34, true);
      }
      for (let i = 0; i < 9; i++)
        truck.box(-12.4 + i * 3.05, -12.1 + i * 3.05, -2.9, 2.9, LOW + 0.1, LOW + 0.4, '#8a9396');
    });
    /* ゴンドラ。両側に客室、まん中に車 */
    cab.box(-HALF, HALF, -WIDE, WIDE, Z - 0.75, Z - 0.02, '#b9bfbe', '#7c8183');
    cab.box(-HALF, HALF, -WIDE + 0.4, WIDE - 0.4, Z - 1.2, Z - 0.75, '#5f676a');
    for (const s of [-1, 1]) {
      const f = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]),
        [y0, y1] = f(2.55, WIDE);
      cab.box(-HALF, HALF, y0, y1, Z + 2.5, Z + 3.1, WHITE);
      cab.box(-HALF, HALF, ...f(WIDE - 0.1, WIDE), Z - 0.02, Z + 0.95, WHITE);
      for (const x of [-HALF + 0.2, HALF - 0.2]) cab.box(x - 0.2, x + 0.2, ...f(WIDE - 0.35, WIDE), Z, Z + 2.6, WHITE);
      cab.box(-HALF + 1.6, -HALF + 5, ...f(WIDE, WIDE + 0.02), Z + 0.1, Z + 0.8, '#2f6a45');
      cab.as(GLASS, () => {
        for (let i = 0; i < 7; i++)
          cab.box(
            -HALF + 0.5 + i * 2.67,
            -HALF + 3.05 + i * 2.67,
            ...f(WIDE - 0.08, WIDE - 0.03),
            Z + 0.95,
            Z + 2.5,
            '#2a363d',
          );
      });
      for (let i = 0; i <= 7; i++) {
        const x = mix(-HALF + 0.2, HALF - 0.2, i / 7);
        cab.box(x - 0.05, x + 0.05, ...f(2.55, 2.65), Z, Z + 2.5, WHITE);
      }
      cab.box(-HALF, HALF, ...f(2.55, 2.62), Z + 0.9, Z + 1, WHITE);
    }
    const rope = made((k) => {
        for (const [a, b] of HANG) k.rod(a, b, 0.055, '#4a5054', 5);
      }),
      moves = (o: number): M4[] => [T(shift(o), 0, 0)];
    return {
      still: m,
      parts: { cab, truck, rope },
      pose: (o) => ({ cab: moves(o), truck: moves(o), rope: moves(o) }),
      /* 桁の中のレールを走る 25 m の台車・36 個の車輪・つりワイヤは公式の説明で確認した。モーター 12 台の置き場所は資料がなく、描かない */
      works: () => {
        const g = '#888888',
          frame = made((w) => {
            for (const y of [-2.9, 2.9]) w.box(-12.5, 12.5, y - 0.25, y + 0.25, LOW + 0.25, LOW + 0.8, g);
            for (let i = 0; i < 6; i++)
              w.beam([-12 + i * 4.8, -2.9, LOW + 0.5], [-12 + i * 4.8, 2.9, LOW + 0.5], 0.3, 0.3, g);
          }),
          wheels = made((w) => {
            for (const y of [-2.9, 2.9])
              for (let i = 0; i < 18; i++)
                w.rod([-12 + i * 1.41, y - 0.2, LOW], [-12 + i * 1.41, y + 0.2, LOW], 0.42, g, 14, 0.42, true);
          }),
          rail = made((w) => {
            for (const y of [-2.9, 2.9]) w.box(-X, X, y - 0.1, y + 0.1, LOW - 0.6, LOW - 0.42, g);
          });
        return {
          hide: ['rope'],
          mute: ['truck'],
          parts: {
            frame: { mesh: frame, tone: DRIVE },
            wheels: { mesh: wheels, tone: DRIVE },
            rail: { mesh: rail, tone: FRAME },
          },
          pose: (o) => ({ frame: moves(o), wheels: moves(o), rail: [ident()] }),
          ropes: (o): Rope[] => {
            const x = shift(o);
            return HANG.map(([a, b]) => ({
              tone: HOLD,
              p: [[a[0] + x, a[1], a[2]] as V3, [b[0] + x, b[1], b[2]] as V3],
            }));
          },
        };
      },
    };
  },
};
