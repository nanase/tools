import { type Bridge, DRIVE, HOLD, type Rope } from '../bridge';
import { apply, chain, clamp, FLIP, type M4, mul, R, rng, T, type V3 } from '../math';
import { GLASS, METAL, Mesh } from '../mesh';
import { tallship, tour, yacht } from '../ships';
import { farBank, house, sideBox, tree } from '../town';
import { drum, made, pulley } from '../works';

/**
 * インダーハウン橋。左右の桁が、2 本に分かれた岸の桁の間へ滑り込む。開く幅 50 m・全長 180 m・幅 7 m、
 * 前の車輪の直径 1.8 m、先の厚さ 0.3 m は資料の値。道の曲がりは簡単にし、桁はまっすぐに動かす
 */
const HALF = 3.5,
  /** 動く桁の後ろの端・前の車輪の位置・滑る長さ */
  TAIL = -53,
  FRONT = -26.5,
  RUN = 25.6,
  WR = 0.9,
  /** 岸の桁の上の道の中心 */
  LANE = -5.9,
  WHITE = '#e6e8e6',
  WHITE2 = '#cfd3d2',
  PAVE = '#8f9496',
  RAIL = '#b8bfc3';
const zAt = (x: number): number => (Math.abs(x) > 100 ? 2.1 : 2.1 + 3.9 * (1 - (x / 100) ** 2));
const deep = (x: number): number => {
  const a = Math.abs(x),
    f = -FRONT;
  return a < f ? 0.3 + 1.9 * (a / f) ** 1.3 : 2.2 - (1 * (a - f)) / (-TAIL - f);
};
const under = (x: number): number => zAt(x) - deep(x);
/** 岸の桁の内側のレールの高さ */
const track = (x: number): number => 3.62 + (x - TAIL) * 0.035;
/** 前の車輪の上と後ろのレールに載ったまま下がるので、桁は少し傾く */
const leafAt = (o: number): M4 => {
  const d = o * RUN,
    base = track(TAIL - d),
    a = (under(FRONT) - base - under(FRONT + d) + track(TAIL)) / (FRONT - TAIL + d);
  return chain(T(TAIL - d, 0, base), R([0, 1, 0], -a), T(-TAIL, 0, -track(TAIL)));
};
const both = (m: M4): M4[] => [m, mul(FLIP, m)];
/** 道の中心。岸の桁の上から、斜めに動く桁へ移る */
const mid = (x: number): number => {
  const k = clamp((Math.abs(x) - 37) / 16),
    e = k * k * (3 - 2 * k);
  return x < 0 ? LANE * e : -LANE * e;
};
const slope = (x: number): number => (mid(x + 0.1) - mid(x - 0.1)) / 0.2;

export const inder: Bridge = {
  span: 62,
  sky: { a: -62, e: 32, x: [-84, 64], y: [70, 10], z: 14, p: { a: -46, e: 40, x: [-62, 46] } },
  marks: [
    { t: '前の車輪', c: 'h', at: () => [FRONT, -1.7, under(FRONT) - WR], x: 70, y: 62 },
    { t: '開く用と閉じる用のワイヤ', c: 'd', at: () => [-82, -3.3, track(-82) + 0.2], x: 10, y: -78, sx: 40, sy: -84 },
  ],
  say: { open: '左右の桁が岸へ滑り込む', close: '左右の桁が伸びてつながる' },
  spec: {
    reach: 150,
    stop: 57.6,
    gate: 54.4,
    open: 13,
    close: 13,
    shipV: 6.4,
    shipFar: 160,
    hold: 34,
    ships: [{ len: 14 }, { len: 44.9 }, { len: 21 }],
    lanes: [
      { kind: 'bike', dir: 1, off: -0.6, every: 4.4, v: 4.6 },
      { kind: 'bike', dir: -1, off: -0.6, every: 4.8, v: 4.6 },
      { kind: 'walk', dir: 1, off: -1.5, every: 3.6, v: 1.7 },
      { kind: 'walk', dir: -1, off: -1.5, every: 3.4, v: 1.7 },
    ],
  },
  look: { water: [0.05, 0.095, 0.115], ripple: 0.46, sunDir: [0.4, -0.66, 0.64], horizon: [0.7, 0.78, 0.86] },
  shade: { at: [-8, 0, 6], r: 104 },
  views: {
    shore: { eye: [8, -76, 21], at: [-14, 0, 5], fov: 0.82 },
    ship: { eye: [6, -92, 12], at: [0, 0, 7], fov: 0.78 },
    deck: { eye: [-73, -7.6, 7.2], at: [-32, -0.5, 5.2], fov: 0.92 },
  },
  mech: {
    eye: [-28, -44, 21],
    at: [-46, 0, 3.4],
    fov: 0.94,
    tall: { eye: [-20, -76, 40], at: [-46, 0, 3], fov: 0.72 },
  },
  path: (dir, s, off) => {
    const x = dir * s,
      a = Math.atan(slope(x));
    return {
      p: [x - Math.sin(a) * dir * off, mid(x) + Math.cos(a) * dir * off, zAt(x)],
      a: dir > 0 ? a : a + Math.PI,
    };
  },
  cars: ['car'],
  ships: () => [yacht(14, '#eef0ec'), tallship(44), tour(21, '#eef2f3', '#3f8aa3')],
  gates: [
    { at: [-55.6, -8, zAt(55.6)], dir: [0, 1, 0], len: 4.2 },
    { at: [55.6, 8, zAt(55.6)], dir: [0, -1, 0], len: 4.2 },
  ],
  lights: [
    { at: [-58.6, -8.2, zAt(58.6)], face: [-1, 0, 0] },
    { at: [58.6, 8.2, zAt(58.6)], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      d = new Mesh(),
      fence = new Mesh(),
      roller = new Mesh(),
      r = rng(2016);
    /** 縦の格子の手すり。道の曲がりに沿わせず、x に沿って立てる */
    const grille = (k: Mesh, x0: number, x1: number, y: number, step = 0.62): void =>
      k.as(METAL, () => {
        const n = Math.max(1, Math.round((x1 - x0) / step)),
          lean = Math.sign(y) * 0.16;
        for (let i = 0; i <= n; i++) {
          const x = x0 + ((x1 - x0) * i) / n,
            z = zAt(x);
          k.beam([x, y, z - 0.05], [x, y + lean, z + 1.12], 0.03, 0.12, RAIL);
        }
        const parts = Math.max(1, Math.round((x1 - x0) / 6));
        for (let i = 0; i < parts; i++) {
          const a = x0 + ((x1 - x0) * i) / parts,
            b = x0 + ((x1 - x0) * (i + 1)) / parts;
          k.beam([a, y + lean, zAt(a) + 1.16], [b, y + lean, zAt(b) + 1.16], 0.16, 0.07, '#d9dee0');
        }
      });
    /** 断面を x に沿って張った桁。上の面・側面・底 */
    const girder = (
      k: Mesh,
      x0: number,
      x1: number,
      n: number,
      y0: number,
      y1: number,
      low: (x: number) => number,
      tuck: number,
      top: string,
    ): void => {
      const sec = (x: number): V3[] => {
        const z = zAt(x);
        return [
          [x, y0, z],
          [x, y1, z],
          [x, y1, z - 0.3],
          [x, y1 - tuck, low(x)],
          [x, y0 + tuck, low(x)],
          [x, y0, z - 0.3],
        ];
      };
      for (let i = 0; i < n; i++) {
        const a = sec(x0 + ((x1 - x0) * i) / n),
          b = sec(x0 + ((x1 - x0) * (i + 1)) / n);
        for (let j = 0; j < 6; j++) {
          const e = (j + 1) % 6;
          k.quad(a[j], b[j], b[e], a[e], j === 0 ? top : j === 3 ? '#b9bdbb' : WHITE);
        }
      }
      for (const [x, s] of [
        [x0, -1],
        [x1, 1],
      ] as const) {
        const p = sec(x);
        for (const [a, b, c, e] of [
          [0, 1, 2, 5],
          [5, 2, 3, 4],
        ])
          if (s > 0) k.quad(p[a], p[b], p[c], p[e], WHITE2);
          else k.quad(p[e], p[c], p[b], p[a], WHITE2);
      }
    };
    girder(d, TAIL, 0, 26, -HALF, HALF, under, 1.1, PAVE);
    grille(d, TAIL + 0.2, -0.4, HALF - 0.1);
    grille(d, -38, -0.4, -HALF + 0.1);
    d.as(METAL, () => {
      for (const z of [0.6, 1.16]) d.box(TAIL, TAIL + 0.08, -HALF, HALF, zAt(TAIL) + z - 0.05, zAt(TAIL) + z, RAIL);
      for (let i = 0; i <= 8; i++)
        d.box(TAIL, TAIL + 0.07, -HALF + i * 0.86, -HALF + 0.05 + i * 0.86, zAt(TAIL), zAt(TAIL) + 1.16, RAIL);
    });
    for (let i = 0; i < 12; i++) {
      const x = -35 + i * 3;
      d.quad(
        [x, 0.05, zAt(x) + 0.015],
        [x, -0.05, zAt(x) + 0.015],
        [x + 1.4, -0.05, zAt(x + 1.4) + 0.015],
        [x + 1.4, 0.05, zAt(x + 1.4) + 0.015],
        '#f1f1ec',
      );
    }
    /* 桁の口の前で、床から立ち上がる柵 */
    fence.as(METAL, () => {
      for (let i = 0; i <= 24; i++) {
        const x = -52.6 + i * 0.62;
        fence.box(x - 0.03, x + 0.03, -3.72, -3.62, zAt(x) - 1.2, zAt(x), '#d9a521');
      }
      fence.beam([-52.6, -3.67, zAt(52.6) - 0.05], [-37.7, -3.67, zAt(37.7) - 0.05], 0.12, 0.12, '#d9a521');
    });
    /* 前の車輪。軸が原点 */
    roller.as(METAL, () => {
      roller.rod([0, -0.16, 0], [0, 0.16, 0], WR, '#7d868b', 26, WR, true);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        roller.box(
          Math.cos(a) * 0.52 - 0.12,
          Math.cos(a) * 0.52 + 0.12,
          -0.18,
          0.18,
          Math.sin(a) * 0.52 - 0.12,
          Math.sin(a) * 0.52 + 0.12,
          '#59626a',
        );
      }
    });
    const wood = '#7b6248';
    m.shell(() => {
      for (const s of [-1, 1])
        m.in(s > 0 ? FLIP : T(0, 0, 0), () => {
          /* 2 本に分かれた岸の桁。広い方が道になる */
          const low = (x: number): number => zAt(x) - (x > -40 ? 1.2 + ((x + 40) / 14) * 0.7 : 1.35);
          girder(m, -84, FRONT + 0.6, 24, -8.3, -3.62, low, 0.8, PAVE);
          girder(m, -84, FRONT + 0.6, 24, 3.62, 5.6, low, 0.3, WHITE2);
          girder(m, -100, -84, 6, -8.3, 5.6, (x) => zAt(x) - 1.4, 1, PAVE);
          grille(m, -100, FRONT + 0.4, -8.2);
          grille(m, -100, FRONT + 0.4, 5.5);
          grille(m, -84, -54, -3.75);
          grille(m, -84, FRONT, 3.75);
          for (let i = 0; i < 16; i++) {
            const x = -99 + i * 2.9;
            m.quad(
              [x, LANE + 0.05, zAt(x) + 0.015],
              [x, LANE - 0.05, zAt(x) + 0.015],
              [x + 1.4, LANE - 0.05, zAt(x + 1.4) + 0.015],
              [x + 1.4, LANE + 0.05, zAt(x + 1.4) + 0.015],
              '#f1f1ec',
            );
          }
          /* 前へ傾いた橋脚と、車輪の台 */
          m.block(-3, [-37, -28.6, -4.6, 4.6], 0.5, [-37, -28.6, -4.6, 4.6], '#a9aaa4');
          for (const y of [-6.4, 4.6])
            m.block(
              0.4,
              [-36, -31.6, y - 0.7, y + 0.7],
              low(FRONT) + 0.05,
              [-31, FRONT + 0.4, y - 0.9, y + 0.9],
              WHITE2,
            );
          m.block(0.4, [-35, -30.6, -3, 3], under(FRONT) - WR * 2 - 0.25, [-29.4, -25.8, -3.3, 3.3], WHITE2);
          for (const y of [-2.3, -1.1, 1.1, 2.3])
            m.box(FRONT - 0.5, FRONT + 0.5, y - 0.12, y + 0.12, under(FRONT) - 2.2, under(FRONT) - 0.8, '#6c757a');
          /* 橋脚を守る杭 */
          for (const y of [-1, 1])
            for (let i = 0; i < 4; i++) {
              m.rod([-28.4, y * (12 + i * 6), -4], [-28.4, y * (12 + i * 6), 1.9], 0.36, '#3c352c', 9, 0.36, true);
              m.rod(
                [-28.4, y * (11 + i * 5.8), 0.9 + (i % 2) * 0.6],
                [-28.4, y * (17 + i * 5.8), 0.9 + (i % 2) * 0.6],
                0.22,
                wood,
                6,
              );
            }
        });
    });
    /* 岸 */
    for (const s of [-1, 1]) {
      const q = sideBox(m, s);
      q(72, 420, -330, 330, -4, 1.95, '#8f8a80', '#aeb0ac');
      q(71.6, 73, -330, 330, 1.7, 2.1, '#6f675a', '#8e8572');
      for (const y of [-1, 1])
        for (let i = 0; i < 4; i++)
          m.rod([s * 71, y * (18 + i * 13), -3], [s * 71, y * (18 + i * 13), 2.9], 0.3, '#5b4a36', 8, 0.3, true);
      for (let i = 0; i < 12; i++)
        tree(
          m,
          s * (92 + (i % 3) * 7),
          (i % 2 ? 1 : -1) * (18 + i * 12),
          2,
          2.8 + r() * 1.4,
          i + s * 70 + 90,
          '#567048',
          '#71895a',
        );
    }
    farBank(m, 332, 2, ['#8a574a', '#cfc6b0', '#9a6a58', '#dcd6c6'], '#7e5a4e', 16);
    /* 左は古い倉庫と色とりどりの家、右は角ばった劇場 */
    const paint = ['#8a574a', '#b48f63', '#d8c69c', '#7e95a4', '#9a6a58', '#e2dbc8'];
    for (let i = 0; i < 9; i++) {
      const y = -170 + i * 38 + (i > 4 ? 14 : 0);
      if (Math.abs(y) < 24) continue;
      house(m, -128 - r() * 6, y, 2, 20, 30, 5, i % 3 === 1 ? '#754a3f' : paint[i % 6], '#96604f', 'gableY', 3.2);
      house(m, -168, y + 10, 2, 22, 30, 5, paint[(i + 2) % 6], '#5a5f62', 'gableY', 3.2);
    }
    for (const [x, y] of [
      [104, 70],
      [110, 122],
      [108, -112],
    ])
      house(m, x, y, 2, 26, 44, 5, '#754a3f', '#8c5848', 'gableY', 3.3);
    m.box(96, 150, -84, -34, 1.9, 9, '#3a3f42', '#4c5052');
    m.as(GLASS, () => m.box(95.8, 96, -83, -35, 3, 8.6, '#5a6a70'));
    m.box(112, 138, -74, -48, 9, 33, '#6b4a35', '#574032');
    for (let i = 0; i < 14; i++) m.box(111.9, 138.1, -74.1, -47.9, 10 + i * 1.65, 10.12 + i * 1.65, '#533725');
    const wheels = (o: number): M4[] => {
      const spin = R([0, 1, 0], (-o * RUN) / WR);
      return [-1.7, 1.7].flatMap((y) => both(mul(T(FRONT, y, under(FRONT) - WR), spin)));
    };
    return {
      still: m,
      parts: { leaf: d, fence, roller },
      pose: (o, s) => ({ leaf: both(leafAt(o)), fence: both(T(0, 0, 1.2 * s.gate)), roller: wheels(o) }),
      /* 前の車輪・後ろの車輪の組・開く綱と閉じる綱・岸の地下のドラムは、設計者の論文（建設前）で確かめた。ドラムの位置と大きさは見積もり */
      works: () => {
        const g = '#888888',
          big = made((w) => {
            for (const y of [-0.16, 0.16]) w.rod([0, y - 0.02, 0], [0, y + 0.02, 0], WR, g, 32);
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              w.beam([0, 0, 0], [Math.cos(a) * WR, 0, Math.sin(a) * WR], 0.08, 0.08, g);
            }
            w.rod([0, -0.5, 0], [0, 0.5, 0], 0.15, g, 12, 0.15, true);
          }),
          rear = made((w) => {
            for (const y of [-3.45, 3.45]) {
              for (const x of [0.4, 1.3])
                w.rod(
                  [TAIL + x, y - 0.1, track(TAIL) + 0.02],
                  [TAIL + x, y + 0.1, track(TAIL) + 0.02],
                  0.42,
                  g,
                  18,
                  0.42,
                  true,
                );
              w.beam([TAIL + 0.1, y, track(TAIL) + 0.5], [TAIL + 1.7, y, track(TAIL) + 0.5], 0.14, 0.24, g);
            }
          }),
          reel = drum(0.7, 1.4),
          sheave = pulley(0.45, 0.16, 5),
          DX = -92,
          DZ = 0.6,
          SX = -32;
        return {
          mute: ['roller'],
          parts: {
            big: { mesh: big, tone: HOLD },
            rear: { mesh: rear, tone: HOLD },
            reel: { mesh: reel, tone: DRIVE },
            sheave: { mesh: sheave, tone: DRIVE },
          },
          pose: (o) => {
            const run = o * RUN;
            return {
              big: wheels(o),
              rear: both(leafAt(o)),
              reel: [-3.3, 3.3].flatMap((y) => both(mul(T(DX, y, DZ), R([0, 1, 0], -run / 0.7)))),
              sheave: [-3.3, 3.3].flatMap((y) => both(mul(T(SX, y, track(SX) - 0.6), R([0, 1, 0], run / 0.45)))),
            };
          },
          ropes: (o): Rope[] => {
            const run = o * RUN,
              tail = apply(leafAt(o), [TAIL, 0, track(TAIL)]);
            return [-3.3, 3.3].flatMap((y) =>
              [1, -1].flatMap((k) => {
                const f = (p: V3): V3 => (k > 0 ? p : [-p[0], -p[1], p[2]]),
                  hook: V3 = [tail[0], y, tail[2] + 0.2];
                return [
                  { tone: DRIVE, run, p: [hook, [-88, y, track(-88) + 0.2] as V3, [DX, y, DZ + 0.7] as V3].map(f) },
                  {
                    tone: DRIVE,
                    run,
                    p: [
                      [DX, y, DZ - 0.7] as V3,
                      [-88, y, track(-88) - 0.9] as V3,
                      [SX, y, track(SX) - 1.05] as V3,
                      [SX + 0.45, y, track(SX) - 0.6] as V3,
                      [SX, y, track(SX) - 0.15] as V3,
                      [hook[0] + 1.6, y, hook[2] - 0.35] as V3,
                    ].map(f),
                  },
                ];
              }),
            );
          },
        };
      },
    };
  },
};
