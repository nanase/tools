import { type Bridge, DRIVE, FRAME, HOLD, straight } from '../bridge';
import { clamp, ident, type M4, mul, RZ, rng, T, TAU, type V3 } from '../math';
import { GLASS, METAL, Mesh } from '../mesh';
import { barge, narrow, tour } from '../ships';
import { ground, hills, tree } from '../town';
import { made, teeth } from '../works';

/**
 * バートン水路橋。水を入れたままの水路が、中央の島の軸のまわりに 90° 回る。長さ 71 m・水路の幅 5.8 m・深さ 1.8 m・
 * ローラー 64 個・円形のレールの直径 8.2 m は資料の値。高さと塔の大きさは写真からの見積もり
 */
const L = 35.5,
  /** 水路の底・水面・側板の上 */
  BED = 7.9,
  WATER = 9.7,
  LIP = 10.15,
  IN = 2.9,
  OUT = 3.62,
  /** 上の弦の高さ */
  top = (x: number): number => 15.6 + 1.5 * (1 - (x / L) ** 2),
  RING = 4.1,
  RAILZ = 6.2,
  EDGE = 36.2,
  STEEL = '#8b9aa3',
  STEEL2 = '#74848e',
  PALE = '#e3e6e4',
  BRICK = '#75483d',
  WET = '#4a5136';
/** 岸の地面の高さ。上の運河のまわりだけ高い土手になる */
const land = (x: number, y: number): number => {
  const s = (a: number): number => {
      const k = clamp(a);
      return k * k * (3 - 2 * k);
    },
    dam = 1 - s((Math.abs(y) - 11) / 16),
    hill = s((Math.abs(x) - 44) / 42);
  return 2 + 8.2 * Math.max(dam, hill);
};

export const barton: Bridge = {
  span: 58,
  shipX: 19,
  sky: { a: -58, e: 33, x: [-56, 56], y: [70, 10], z: 16, p: { a: -44, e: 42, x: [-44, 44] } },
  marks: [
    { t: '64 個のローラー', c: 'h', at: () => [0, -RING, RAILZ + 0.3], x: -86, y: 40, sx: -76, sy: 62 },
    { t: '歯車', c: 'd', at: () => [4.9, -3.3, RAILZ - 0.2], x: 84, y: 52, sx: 80, sy: 58 },
  ],
  say: {
    clear: '運河の船が渡り終えるのを待つ',
    gate: '扉を閉めて水を止める',
    open: '水を入れたまま回る',
    close: '回って元の向きに戻る',
    lift: '扉を開けて運河をつなぐ',
  },
  spec: {
    reach: 128,
    stop: 45,
    gate: 37.4,
    open: 15,
    close: 15,
    shipV: 6,
    shipFar: 150,
    hold: 46,
    leave: 40,
    ships: [{ len: 40 }, { len: 24 }],
    lanes: [
      { kind: 'boat', dir: 1, off: -1.45, every: 17, v: 3.4 },
      { kind: 'boat', dir: -1, off: -1.45, every: 19, v: 3.4 },
    ],
  },
  look: {
    water: [0.055, 0.075, 0.06],
    ripple: 0.24,
    sunDir: [0.36, -0.7, 0.62],
    ground: [0.22, 0.26, 0.16],
    horizon: [0.72, 0.79, 0.84],
  },
  shade: { at: [0, 0, 9], r: 78 },
  views: {
    shore: { eye: [34, -78, 25], at: [2, 0, 8], fov: 0.78 },
    ship: { eye: [22, -98, 12], at: [6, 0, 9], fov: 0.74 },
    deck: { eye: [-62, -5.4, 14.6], at: [-18, 0, 10], fov: 0.86 },
  },
  mech: {
    eye: [17, -32, 17],
    at: [0, 0, 7.6],
    fov: 0.74,
    tall: { eye: [22, -48, 24], at: [0, 0, 7.6], fov: 0.6 },
  },
  path: straight(() => WATER),
  cars: ['car'],
  ships: () => [barge(40, '#3a2f2b'), tour(24, '#f1f1ea', '#2f6a54')],
  boat: () => narrow().mesh,
  gates: [],
  lights: [
    { at: [-39, -5.4, LIP], face: [-1, 0, 0] },
    { at: [39, 5.4, LIP], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      t = new Mesh(),
      leaf = new Mesh(),
      ring = new Mesh(),
      r = rng(1894),
      grass = '#6f8450',
      stone = '#8f897b';
    /* 岸の地面と、上の運河 */
    const xs = [EDGE + 0.6, 40, 44, 50, 56, 62, 70, 80, 92, 130, 200, 420],
      ys = [5.2, 8, 11, 14, 18, 22, 27, 40, 80, 160, 420];
    for (const s of [-1, 1])
      for (const e of [-1, 1]) {
        const flip = s * e < 0,
          X = s < 0 ? xs.map((x) => -x).reverse() : xs,
          Y = e < 0 ? ys.map((y) => -y).reverse() : ys;
        ground(m, X, Y, land, () => grass);
        /* 水ぎわの石積み */
        const f = s * (EDGE + 0.6);
        for (let i = 1; i < ys.length; i++) {
          const a = e * ys[i - 1],
            b = e * ys[i],
            p: V3[] = [
              [f, a, -3],
              [f, b, -3],
              [f, b, land(f, b)],
              [f, a, land(f, a)],
            ];
          if (flip) m.quad(p[0], p[1], p[2], p[3], stone);
          else m.quad(p[3], p[2], p[1], p[0], stone);
        }
      }
    for (const s of [-1, 1]) {
      const box = (a: number, b: number, y0: number, y1: number, z0: number, z1: number, c: string, d = c): void =>
        m.box(Math.min(s * a, s * b), Math.max(s * a, s * b), y0, y1, z0, z1, c, d);
      box(EDGE, 420, -5.3, 5.3, -3, BED, stone);
      for (const y of [-1, 1]) {
        box(EDGE, 420, Math.min(y * IN, y * 5.4), Math.max(y * IN, y * 5.4), BED, LIP, BRICK, '#b1a893');
        box(
          EDGE - 0.05,
          EDGE + 1.6,
          Math.min(y * IN, y * 7),
          Math.max(y * IN, y * 7),
          -3,
          LIP + 0.1,
          '#684238',
          '#a89f8b',
        );
        box(EDGE + 2, 420, Math.min(y * 5.4, y * 5.5), Math.max(y * 5.4, y * 5.5), LIP, LIP + 0.06, '#c9bfa6');
      }
      m.as(GLASS, () => box(EDGE + 0.1, 420, -IN, IN, BED, WATER, WET));
      /* 岸の端の、白い横桁の門 */
      for (const y of [-1, 1]) box(EDGE + 0.3, EDGE + 1.3, y * 4 - 0.5, y * 4 + 0.5, LIP, 15.4, STEEL);
      box(EDGE + 0.2, EDGE + 1.4, -4.6, 4.6, 14.4, 15.8, PALE);
      for (let i = 0; i < 64; i++) {
        const x = 46 + r() * 130,
          y = (r() < 0.5 ? -1 : 1) * (10 + r() * 190);
        tree(m, s * x, y, land(x, y) - 0.2, 3 + r() * 3, i + s * 90 + 100, '#4d6a3e', '#66813f');
      }
      for (let i = 0; i < 34; i++) {
        const y = (i % 2 ? 1 : -1) * (12 + i * 5 + r() * 3);
        m.ball([s * (EDGE + 2 + r() * 3), y, land(38, y) + 0.4], 1.2 + r(), '#5f7a40', 8, 5, [1.2, 1.3, 0.8]);
      }
    }
    hills(
      m,
      [
        [-420, 900, 46, 460],
        [260, 1000, 40, 520],
        [900, 300, 50, 460],
      ],
      '#7c8f78',
    );
    /* 船舶運河の中の細長い島と、れんが造りの塔 */
    m.box(-4.6, 4.6, -92, 46, -4, 2.1, stone, '#8d9068');
    m.box(-4.9, 4.9, -92.4, 46.4, 1.7, 2.2, '#a59d8c', '#a59d8c');
    m.box(-4.2, 4.2, -91.6, 45.6, 2.1, 2.24, '#7a8a52', '#86945c');
    const tx = 0,
      ty = -47;
    m.box(tx - 3.6, tx + 3.6, ty - 3.6, ty + 3.6, 2, 5, '#5f4a44');
    m.box(tx - 3.3, tx + 3.3, ty - 3.3, ty + 3.3, 5, 19.4, BRICK);
    for (const z of [8.6, 15.6]) m.box(tx - 3.5, tx + 3.5, ty - 3.5, ty + 3.5, z, z + 0.35, '#5f4a44');
    for (const [a, b] of [
      ['x', -1],
      ['x', 1],
      ['y', -1],
      ['y', 1],
    ] as const) {
      const c = a === 'x' ? tx : ty,
        o = a === 'x' ? ty : tx;
      for (let i = 0; i < 3; i++)
        m.panes(a, c + b * 3.3, b, o - 2.3, o + 2.3, 5.8 + i * 4.6, 8.4 + i * 4.6, 2, 1, 1, 1.9);
      m.panes(a, c + b * 3.3, b, o - 3, o + 3, 17.4, 19.1, 4, 1, 1.2, 1.5);
    }
    m.block(19.4, [tx - 4, tx + 4, ty - 4, ty + 4], 21.6, [tx - 0.4, tx + 0.4, ty - 0.4, ty + 0.4], '#59636a');
    m.box(tx - 0.6, tx + 0.6, ty - 3.66, ty - 3.58, 2.2, 4.5, '#4fa07a');
    for (let i = 0; i < 4; i++) {
      m.box(tx - 5.2, tx - 3.4, ty - 2.6, ty + 2.6, 5.1 + i * 3.6, 5.25 + i * 3.6, '#a8322b');
      m.beam(
        [tx - 4.6, ty + (i % 2 ? 2.4 : -2.4), 5.2 + i * 3.6],
        [tx - 4.6, ty + (i % 2 ? -2.4 : 2.4), 8.8 + i * 3.6 - (i === 3 ? 3 : 0)],
        0.9,
        0.14,
        '#a8322b',
      );
      m.box(tx - 5.22, tx - 5.14, ty - 2.6, ty + 2.6, 6.2 + i * 3.6, 6.3 + i * 3.6, '#a8322b');
    }
    /* 回る部分を受ける石の台 */
    m.shell(() => {
      m.rod([0, 0, 1.8], [0, 0, 5.2], 5.4, '#9b9484', 36, 5.1, true);
      m.rod([0, 0, 5.2], [0, 0, 5.9], 5.4, '#aaa392', 36, 5.4, true);
    });
    m.as(METAL, () => m.rod([0, 0, 5.8], [0, 0, RAILZ], RING + 0.35, '#5d666a', 40, RING + 0.35, true));
    /* 回る水路 */
    t.as(METAL, () => {
      t.box(-L, L, -OUT, OUT, BED - 0.9, BED - 0.1, STEEL2);
      for (const y of [-1, 1]) {
        const at = (x: number, z: number): V3 => [x, y * OUT, z];
        t.box(-L, L, Math.min(y * IN, y * OUT), Math.max(y * IN, y * OUT), BED - 0.9, LIP, STEEL, '#9aa7ae');
        const n = 14;
        for (let i = 0; i <= n; i++) {
          const x = -L + 0.4 + ((L * 2 - 0.8) * i) / n;
          t.beam(at(x, BED - 0.9), at(x, top(x)), 0.34, 0.5, STEEL);
          if (i < n) {
            const e = x + (L * 2 - 0.8) / n;
            if (i < n / 2) t.beam(at(x, top(x)), at(e, LIP), 0.24, 0.34, STEEL2);
            else t.beam(at(x, LIP), at(e, top(e)), 0.24, 0.34, STEEL2);
            t.beam(at(x, top(x)), at(e, top(e)), 0.62, 0.5, '#dfe3e2');
            t.beam([x, -OUT, top(x)], [e, OUT, top(e)], 0.12, 0.14, STEEL2);
            t.beam([x, OUT, top(x)], [e, -OUT, top(e)], 0.12, 0.14, STEEL2);
          }
          if (y > 0) t.beam([x, -OUT, top(x)], [x, OUT, top(x)], 0.24, 0.3, STEEL2);
        }
      }
      for (const x of [-L + 0.4, L - 0.4])
        t.box(x - 0.4, x + 0.4, -OUT - 0.2, OUT + 0.2, top(L) - 1, top(L) + 0.4, PALE);
      t.rod([0, 0, RAILZ + 0.6], [0, 0, BED - 0.9], RING + 0.2, STEEL2, 40, RING + 0.2, true);
    });
    t.as(GLASS, () => t.box(-L + 0.05, L - 0.05, -IN, IN, BED - 0.1, WATER, WET));
    /* 水を止める扉 1 枚。丁番が原点で、閉じると +y へ渡る */
    leaf.box(-0.16, 0.16, 0, IN * 2, BED - WATER, LIP - WATER - 0.05, '#3c4448', '#8c969a');
    leaf.as(METAL, () => leaf.box(-0.3, 0.3, -0.05, IN * 2 + 0.05, LIP - WATER - 0.05, LIP - WATER + 0.08, '#d9dedd'));
    /* 64 個のころ */
    ring.as(METAL, () => {
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        ring.rod(
          [c * (RING - 0.28), s * (RING - 0.28), RAILZ + 0.3],
          [c * (RING + 0.28), s * (RING + 0.28), RAILZ + 0.3],
          0.17,
          '#4d565a',
          8,
          0.17,
          true,
        );
      }
    });
    const turn = (o: number): M4 => RZ((o * Math.PI) / 2);
    return {
      still: m,
      parts: { trough: t, ring, leaf },
      pose: (o, s) => {
        const a = turn(o),
          /* 扉は、開いていると側の壁に沿う */
          swing = (1 - s.gate) * 1.52,
          door = (x: number, dir: number): M4 => mul(T(x, -IN + 0.1, WATER), RZ(-dir * swing));
        return {
          trough: [a],
          ring: [turn(o / 2)],
          leaf: [mul(a, door(L - 0.6, -1)), mul(a, door(-L + 0.6, 1)), door(EDGE + 1.9, 1), door(-EDGE - 1.9, -1)],
        };
      },
      /* 中央の軸・64 個のローラー・ラックと小歯車・水路を中央で押し上げる水圧は資料で確認した。小歯車とシリンダーの位置と大きさは見積もり */
      works: () => {
        const g = '#888888',
          N = 96,
          rack = made((w) => {
            const p = teeth(RING + 0.75, 0, TAU, N, 0.26);
            for (let i = 0; i < p.length; i++) {
              const a = p[i],
                b = p[(i + 1) % p.length];
              w.quad([a[0], a[1], RAILZ - 0.4], [b[0], b[1], RAILZ - 0.4], [b[0], b[1], RAILZ], [a[0], a[1], RAILZ], g);
            }
          }),
          PR = 0.62,
          PD = RING + 0.75 + PR,
          PA = -0.6,
          pinion = made((w) => {
            const n = Math.round((N * PR) / (RING + 0.75)),
              p = teeth(PR, 0, TAU, n, 0.26);
            for (let i = 0; i < p.length; i++) {
              const a = p[i],
                b = p[(i + 1) % p.length];
              w.quad([a[0], a[1], -0.4], [b[0], b[1], -0.4], [b[0], b[1], 0], [a[0], a[1], 0], g);
            }
            w.rod([0, 0, -2.4], [0, 0, 0.3], 0.16, g, 12, 0.16, true);
            for (let i = 0; i < 4; i++)
              w.beam([0, 0, -0.2], [Math.cos((i / 4) * TAU) * PR, Math.sin((i / 4) * TAU) * PR, -0.2], 0.1, 0.1, g);
          }),
          ram = made((w) => {
            w.rod([0, 0, 2.4], [0, 0, 5.4], 1.1, g, 28, 1.1, true);
            w.rod([0, 0, 5.4], [0, 0, BED - 0.9], 0.8, g, 24, 0.8, true);
          }),
          rollers = made((w) => {
            for (let i = 0; i < 64; i++) {
              const a = (i / 64) * TAU,
                c = Math.cos(a),
                s = Math.sin(a);
              w.rod(
                [c * (RING - 0.28), s * (RING - 0.28), RAILZ + 0.3],
                [c * (RING + 0.28), s * (RING + 0.28), RAILZ + 0.3],
                0.17,
                g,
                10,
                0.17,
                true,
              );
            }
          }),
          bed = made((w) => {
            for (const z of [RAILZ + 0.08, RAILZ + 0.52])
              for (const k of [-0.3, 0.3]) w.rod([0, 0, z], [0, 0, z + 0.03], RING + k, g, 48);
          });
        return {
          mute: ['ring'],
          parts: {
            rack: { mesh: rack, tone: DRIVE },
            pinion: { mesh: pinion, tone: DRIVE },
            ram: { mesh: ram, tone: HOLD },
            rollers: { mesh: rollers, tone: HOLD },
            bed: { mesh: bed, tone: FRAME },
          },
          pose: (o) => ({
            rack: [turn(o)],
            pinion: [mul(T(PD * Math.cos(PA), PD * Math.sin(PA), RAILZ), RZ((-o * Math.PI * (RING + 0.75)) / 2 / PR))],
            ram: [ident()],
            rollers: [turn(o / 2)],
            bed: [ident()],
          }),
        };
      },
    };
  },
};
