import { type Bridge, DRIVE, HOLD } from '../bridge';
import { chain, ident, type M4, mix, mul, RZ, rng, T, type V3 } from '../math';
import { METAL, Mesh } from '../mesh';
import { cargo, tug } from '../ships';
import { hills, tree } from '../town';
import { arc, made } from '../works';

/**
 * 夢舞大橋。2 つの浮体に載った長さ 410 m の橋が、左の端のピンを軸に、押し船に押されて回る。
 * 浮体部 410 m・最大支間 280 m・幅 33.8 m は資料の値。浮体・アーチの高さ・ピンの位置・回る角度は写真などからの見積もり
 */
const L = 205,
  F = 140,
  W = 16.9,
  /** ピンの位置と、回る角度 */
  PIN: V3 = [-203, 21, 0],
  TURN = 72 * (Math.PI / 180),
  WHITE = '#eceeed',
  WHITE2 = '#d3d7d8',
  WHITE3 = '#b9c0c4',
  ROAD = '#5f6468';
const zAt = (x: number): number => {
  const a = Math.abs(x);
  return a < 330 ? 17 + 10 * (1 - (a / 330) ** 2) : a < 330 + 240 ? 17 - (a - 330) * 0.054 : 4;
};
const turn = (o: number): M4 => chain(T(PIN[0], PIN[1], 0), RZ(o * TURN), T(-PIN[0], -PIN[1], 0));
/** 橋から見た、押し船の位置。前の 2 隻が押し、後ろの 2 隻は戻すときに押す */
const TUGS = [
  { x: 128, s: -1 },
  { x: 152, s: -1 },
  { x: 128, s: 1 },
  { x: 152, s: 1 },
] as const;

export const yumemai: Bridge = {
  span: 380,
  shipX: 82,
  sky: { a: -64, e: 30, x: [-270, 280], y: [330, 60], z: 60, p: { a: -48, e: 40, x: [-215, 210] } },
  marks: [
    { t: '回転のピン', c: 'h', at: () => [PIN[0], PIN[1], 26], x: 46, y: -64 },
    {
      t: '押し船',
      c: 'd',
      at: (o) => {
        const m = turn(o),
          y = -47;
        return [m[0] * 140 + m[4] * y + m[12], m[1] * 140 + m[5] * y + m[13], 6];
      },
      x: 30,
      y: 66,
      sx: 10,
      sy: 74,
    },
  ],
  say: {
    clear: '車が渡り終えるのを待つ',
    gate: 'ピンを差して橋の端を受ける壁を倒し、船が寄る',
    open: '船に押されて橋が回る',
    close: '船に押されて橋が戻る',
    lift: '船が離れ、通行を再開する',
  },
  spec: {
    reach: 520,
    stop: 217,
    gate: 212,
    open: 16,
    close: 16,
    shipV: 34,
    shipFar: 700,
    hold: 90,
    leave: 330,
    ships: [{ len: 140 }],
    lanes: [
      { kind: 'car', dir: 1, off: -4.4, every: 3.4, v: 21 },
      { kind: 'car', dir: 1, off: -8.4, every: 4.2, v: 19 },
      { kind: 'car', dir: -1, off: -4.4, every: 3.6, v: 21 },
      { kind: 'car', dir: -1, off: -8.4, every: 4, v: 19 },
    ],
  },
  look: {
    water: [0.04, 0.085, 0.115],
    ripple: 0.5,
    sunDir: [0.36, -0.66, 0.66],
    horizon: [0.7, 0.79, 0.88],
    fogNear: 900,
    fogFar: 5200,
  },
  shade: { at: [0, 60, 20], r: 330 },
  views: {
    shore: { eye: [44, -330, 74], at: [-34, 10, 22], fov: 0.84 },
    ship: { eye: [120, -480, 60], at: [20, 0, 26], fov: 0.8 },
    deck: { eye: [-268, -6.4, 31], at: [-60, 0, 32], fov: 0.86 },
  },
  mech: {
    eye: [70, -330, 210],
    at: [-46, 70, 0],
    fov: 0.94,
    tall: { eye: [60, -500, 380], at: [-50, 100, 0], fov: 0.78 },
  },
  path: (dir, s, off) => {
    const x = dir * s;
    return { p: [x, dir * off, zAt(x)], a: dir > 0 ? 0 : Math.PI };
  },
  cars: ['car', 'van', 'car', 'van', 'taxi'],
  ships: () => [cargo(140)],
  gates: [
    { at: [-214, -W + 1, zAt(214)], dir: [0, 1, 0], len: 15 },
    { at: [214, W - 1, zAt(214)], dir: [0, -1, 0], len: 15 },
  ],
  lights: [
    { at: [-219, -W + 1.2, zAt(219)], face: [-1, 0, 0] },
    { at: [219, W - 1.2, zAt(219)], face: [1, 0, 0] },
  ],
  build() {
    const m = new Mesh(),
      d = new Mesh(),
      pin = new Mesh(),
      wall = new Mesh(),
      r = rng(2001);
    /** 道の床。x0〜x1 を n 本に分けて張る */
    const deck = (k: Mesh, x0: number, x1: number, n: number): void => {
      for (let i = 0; i < n; i++) {
        const a = mix(x0, x1, i / n),
          b = mix(x0, x1, (i + 1) / n),
          za = zAt(a),
          zb = zAt(b),
          q = (y0: number, z0: number, y1: number, z1: number, c: string): void =>
            k.quad([a, y0, za + z0], [b, y0, zb + z0], [b, y1, zb + z1], [a, y1, za + z1], c);
        q(-W, -0.02, W, -0.02, '#a5aaab');
        for (const s of [-1, 1]) {
          const [u, v] = s < 0 ? [-10.8, -2] : [2, 10.8];
          q(u, 0, v, 0, ROAD);
        }
        q(-0.7, 0.5, 0.7, 0.5, WHITE2);
        q(-W, -3.4, -W, 1.1, WHITE);
        q(W, 1.1, W, -3.4, WHITE);
        q(-W + 0.4, 1.1, -W + 0.4, 0, WHITE2);
        q(W - 0.4, 0, W - 0.4, 1.1, WHITE2);
        q(-W, 1.1, -W + 0.4, 1.1, '#7fa899');
        q(W - 0.4, 1.1, W, 1.1, '#7fa899');
        q(W, -3.4, -W, -3.4, WHITE3);
        if (i % 2 === 0) for (const y of [-6.4, 6.4]) q(y - 0.12, 0.03, y + 0.12, 0.03, '#eef0ee');
      }
      for (const [x, s] of [
        [x0, -1],
        [x1, 1],
      ])
        k.box(x - 0.05, x + 0.05, -W, W, zAt(x) - 3.4, zAt(x) - 0.05, s ? WHITE2 : WHITE);
    };
    deck(d, -L, L, 40);
    d.as(METAL, () => {
      /* アーチ。上と下の 2 本の弧が、根元で 1 本にまとまる */
      const N = 30,
        up = (i: number, y: number): V3 => {
          const u = (i / N) * 2 - 1;
          return [u * F, y, 9 + 57 * (1 - Math.abs(u) ** 2.15)];
        },
        lo = (i: number, y: number): V3 => {
          const u = (i / N) * 2 - 1;
          return [u * F, y, 9 + 49 * (1 - Math.abs(u) ** 2.5)];
        };
      for (const y of [-W - 1.4, W + 1.4]) {
        for (let i = 0; i < N; i++) {
          const thick = 2.2 + 2.6 * Math.abs((i / N) * 2 - 1) ** 3;
          d.beam(up(i, y), up(i + 1, y), 2.2, thick, WHITE);
          d.beam(lo(i, y), lo(i + 1, y), 1.8, 1.5, WHITE2);
        }
        for (let i = 3; i < N - 2; i++) {
          const t = up(i, y),
            z = zAt(t[0]);
          if (t[2] > z + 4) d.beam([t[0], y, z - 1], t, 0.9, 1.5, WHITE);
        }
      }
      for (let i = 9; i <= N - 9; i++) {
        d.beam(up(i, -W - 1.4), up(i, W + 1.4), 1, 1.3, WHITE2);
        if (i < N - 9) {
          d.beam(up(i, -W - 1.4), up(i + 0.5, 0), 0.7, 0.8, WHITE3);
          d.beam(up(i, W + 1.4), up(i + 0.5, 0), 0.7, 0.8, WHITE3);
        }
      }
      /* 浮体の上の脚。V の字と縦の脚 */
      for (const x of [-F, F])
        for (const y of [-W + 1, W - 1]) {
          for (const e of [-1, 1]) {
            d.beam([x + e * 5, y, 6], [x + e * 34, y, zAt(x + e * 34) - 3.2], 3, 3.4, WHITE);
            d.beam([x + e * 20, y, 6], [x + e * 20, y, zAt(x + e * 20) - 3.2], 3, 3, WHITE2);
          }
          d.beam([x, y, 7], [x, -y, 7], 3, 2, WHITE2);
        }
    });
    /* 平たい浮体 */
    for (const x of [-F, F]) {
      d.box(x - 29, x + 29, -29, 29, -4, 6, WHITE, '#c5cbcd');
      d.box(x - 29.3, x + 29.3, -29.3, 29.3, 0.4, 2, '#4d555a');
      for (let i = 0; i < 9; i++)
        for (const s of [-1, 1])
          d.box(x - 27 + i * 6.6, x - 25.6 + i * 6.6, s * 29.3 - 0.8, s * 29.3 + 0.8, 0.8, 4.6, '#23282b');
      for (const s of [-1, 1]) d.box(x - 29, x + 29, s * 28.7 - 0.1, s * 28.7 + 0.1, 6, 7.1, WHITE3);
    }
    /* 両端のゴムの防げん材と、ピンを受ける台 */
    for (const s of [-1, 1])
      for (const y of [-W - 4, W + 4]) {
        d.box(s * (L - 7) - 5, s * (L - 7) + 5, y - 4, y + 4, 13, 19, WHITE);
        d.box(s * (L + 0.6) - 1.4, s * (L + 0.6) + 1.4, y - 3, y + 3, 13.6, 18.4, '#1c2022');
      }
    for (let i = 0; i < 12; i++) {
      const x = -190 + i * 34.5;
      if (Math.abs(x) > F + 10) d.rod([x, W - 0.4, zAt(x)], [x, W - 0.4, zAt(x) + 11], 0.24, '#8f989c', 6, 0.14);
    }
    /* 岸へ続く動かない道と、その脚 */
    m.shell(() => {
      for (const s of [-1, 1]) {
        if (s < 0) deck(m, -780, -L - 2.6, 44);
        else deck(m, L + 2.6, 780, 44);
        for (let i = 0; i < 9; i++) {
          const x = 236 + i * 40,
            z = zAt(x) - 3.4;
          for (const y of [-9, 9]) m.box(s * x - 2, s * x + 2, y - 2.4, y + 2.4, -4, z, WHITE2);
          m.box(s * x - 2.6, s * x + 2.6, -15, 15, z - 2.6, z, WHITE2);
          m.box(s * x - 6, s * x + 6, -14, 14, -4, 2.4, '#a5a9a6');
        }
        /* 橋の端の、海に立つ台 */
        for (const y of [-W - 5, W + 5]) {
          m.box(s * 221 - 13, s * 221 + 13, y - 10, y + 10, -4, 6, '#c9cdcc', '#b3b9b9');
          m.box(s * 224 - 6, s * 224 + 6, y - 5, y + 5, 6, 12, WHITE2);
        }
      }
      m.box(-216, -198, PIN[1] - 8, PIN[1] + 8, -4, 6, '#c9cdcc', '#b3b9b9');
      m.rod([PIN[0], PIN[1], 6], [PIN[0], PIN[1], 12], 3.6, WHITE2, 22, 3.6, true);
    });
    /* 夢洲と舞洲。低い埋め立て地と、港のクレーン */
    for (const s of [-1, 1]) {
      const a = s < 0 ? 340 : 330;
      m.box(Math.min(s * a, s * 2200), Math.max(s * a, s * 2200), -1500, 1500, -4, 3.6, '#9b978c', '#8d9a72');
      m.box(Math.min(s * a, s * (a + 14)), Math.max(s * a, s * (a + 14)), -1500, 1500, 3.4, 4, '#a9a79e', '#b5b2a6');
      for (let i = 0; i < 90; i++) {
        const y = (r() < 0.5 ? -1 : 1) * (34 + r() * 700);
        tree(m, s * (a + 26 + r() * 240), y, 3.6, 5 + r() * 5, i + s * 100 + 120, '#4c6844', '#63804f');
      }
      for (let i = 0; i < 12; i++) {
        const y = (i % 2 ? 1 : -1) * (120 + i * 52);
        m.box(
          s * (a + 330) - 60,
          s * (a + 330) + 60,
          y - 36,
          y + 36,
          3,
          16 + r() * 14,
          ['#cfd3d2', '#b9c3c9', '#d8d2c4'][i % 3],
          '#9aa2a5',
        );
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = -520 - i * 70,
        y = 760 + (i % 2) * 24,
        red = '#b04532';
      for (const e of [-14, 14])
        for (const f of [-9, 9]) m.beam([x + e, y + f, 3], [x + e * 0.8, y + f, 62], 2.4, 2.4, red);
      m.beam([x, y - 90, 64], [x, y + 36, 64], 5, 4, red);
      m.beam([x, y, 62], [x, y, 92], 3, 3, red);
      m.beam([x, y, 92], [x, y - 70, 66], 1, 1, red);
    }
    hills(
      m,
      [
        [-900, 3600, 420, 1500],
        [900, 3900, 360, 1700],
        [2600, 2600, 300, 1300],
        [-3000, 2200, 330, 1300],
      ],
      '#7c909a',
    );
    for (let i = 0; i < 26; i++) {
      const x = 500 + r() * 1500,
        h = 40 + r() * (i % 7 === 3 ? 180 : 80);
      m.box(x, x + 34 + r() * 30, 1700, 1760, 0, h, '#aab6c0', '#9aa7b1');
    }
    /* ピン。ふだんは上がっていて、回す前に下りる */
    pin.as(METAL, () => {
      pin.rod([0, 0, 14], [0, 0, 24], 4.6, WHITE, 26, 4.6, true);
      pin.rod([0, 0, 24], [0, 0, 32], 2.8, WHITE2, 22, 2.8, true);
      pin.rod([0, 0, 6], [0, 0, 14], 1.6, '#8f989c', 18, 1.6, true);
    });
    /* 橋の端を受ける四角い壁。根元の丁番が原点で、上へ立つ */
    wall.as(METAL, () => {
      wall.box(-1.6, 1.6, -6.5, 6.5, 0, 19, WHITE, WHITE2);
      for (const y of [-5, 0, 5]) wall.box(1.6, 3.2, y - 0.5, y + 0.5, 0, 17, WHITE3);
    });
    const walls = (gate: number): M4[] =>
      [-1, 1].flatMap((s) =>
        [-W - 5, W + 5]
          .filter((y) => s > 0 || y < 0)
          .map((y) => {
            const a = gate * 1.25,
              c = Math.cos(a),
              n = Math.sin(a);
            return new Float32Array([s * c, 0, -n, 0, 0, s, 0, 0, s * n, 0, c, 0, s * (L + 5), y, 6, 1]);
          }),
      );
    const boats = (o: number, near: number): M4[] => {
      const a = turn(o);
      return TUGS.map(({ x, s }) => mul(a, mul(T(x, s * (29.6 + 16.6 + 34 * (1 - near)), 0), RZ((-s * Math.PI) / 2))));
    };
    return {
      still: m,
      parts: { deck: d, pin, wall, tug: tug().mesh },
      pose: (o, s) => ({
        deck: [turn(o)],
        pin: [T(PIN[0], PIN[1], 3 * (1 - s.gate))],
        wall: walls(s.gate),
        tug: boats(o, s.gate),
      }),
      /* 回転のピン・倒れる壁・押し船で回すことは資料で確かめた。ピンの形と位置、船の数は見積もり */
      works: () => {
        const g = '#888888',
          axis = made((w) => {
            w.rod([0, 0, 2], [0, 0, 30], 1.6, g, 20, 1.6, true);
            w.rod([0, 0, 13], [0, 0, 22], 4.6, g, 28);
          }),
          float = made((w) => {
            for (const x of [-F, F]) w.box(x - 29, x + 29, -29, 29, -4, 6, g);
          }),
          hull = made((w) => {
            w.box(-15, 10, -5, 5, -1, 3, g);
            w.box(-4, 6, -3, 3, 3, 8, g);
            w.beam([10, 0, 1.5], [16, 0, 1.5], 7, 3, g);
          });
        return {
          mute: ['tug', 'pin'],
          parts: {
            axis: { mesh: axis, tone: HOLD },
            float: { mesh: float, tone: HOLD },
            hull: { mesh: hull, tone: DRIVE },
          },
          pose: (o) => ({ axis: [mul(T(PIN[0], PIN[1], 0), ident())], float: [turn(o)], hull: boats(o, 1) }),
          ropes: (o) => {
            const c: V3 = [PIN[0], PIN[1], 1],
              rad = 410,
              a0 = Math.atan2(-PIN[1], L - PIN[0]),
              p = arc(c, [1, 0, 0], [0, 1, 0], rad, a0, a0 + TURN, 40),
              e = a0 + TURN,
              h = (s: number): V3 => [c[0] + Math.cos(e - 0.05) * (rad + s), c[1] + Math.sin(e - 0.05) * (rad + s), 1];
            return [
              { tone: DRIVE, run: o * TURN * rad, p },
              { tone: DRIVE, p: [h(12), p[40], h(-12)] },
            ];
          },
        };
      },
    };
  },
};
